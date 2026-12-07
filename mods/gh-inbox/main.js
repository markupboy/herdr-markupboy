import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, exec, openOverlay, props, run, setShared, settings, shared, theme, window } from "herdr";
import { pill, section, tab } from "./ui.js";
import { findClone, chooseClone, prepareBranch, checkoutOf, showCheckout } from "./repo.js";

const QUERY = `
fragment pr on PullRequest {
  number title url headRefName isCrossRepository isDraft updatedAt reviewDecision mergeable additions deletions
  repository { nameWithOwner }
  author { login }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
}
{
  review: search(query: "is:open is:pr review-requested:@me archived:false sort:updated-desc", type: ISSUE, first: 40) { nodes { ...pr } }
  direct: search(query: "is:open is:pr user-review-requested:@me archived:false sort:updated-desc", type: ISSUE, first: 40) { nodes { ...pr } }
  mine: search(query: "is:open is:pr author:@me archived:false sort:updated-desc", type: ISSUE, first: 60) { nodes { ...pr } }
}`;

const CACHE = "gh-inbox.sections";
const CLOSED = "gh-inbox.closed";

const SECTIONS = [
  { id: "review", label: "Needs your review", color: "accent" },
  { id: "team", label: "Needs your teams' review", color: "ansi6" },
  { id: "drafts", label: "Drafts", color: "dim" },
  { id: "waiting", label: "Waiting for reviews or checks", color: "ansi3" },
  { id: "action", label: "Needs action", color: "ansi1" },
  { id: "ready", label: "Ready to merge", color: "ansi2" },
];

const TABS = [
  { id: "review", label: "To review", sections: ["review", "team"] },
  { id: "mine", label: "My PRs", sections: ["drafts", "waiting", "action", "ready"] },
];

const checkState = (pr) => pr.commits.nodes[0]?.commit.statusCheckRollup?.state ?? null;
const failed = (pr) => ["FAILURE", "ERROR"].includes(checkState(pr));

function sectionOf(pr) {
  if (pr.isDraft) return "drafts";
  if (pr.reviewDecision === "CHANGES_REQUESTED" || pr.mergeable === "CONFLICTING" || failed(pr)) return "action";
  if (pr.reviewDecision === "APPROVED" && checkState(pr) !== "PENDING") return "ready";
  return "waiting";
}

function age(iso) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}

function status(pr) {
  if (pr.mergeable === "CONFLICTING") return ["Conflicts", "ansi1", "attention"];
  if (failed(pr)) return ["Checks failed", "ansi1", "attention"];
  if (pr.reviewDecision === "CHANGES_REQUESTED") return ["Changes requested", "ansi1", "attention"];
  if (checkState(pr) === "PENDING") return ["Checks running", "ansi3", "live"];
  if (pr.reviewDecision === "APPROVED") return ["Approved", "ansi2", "passed"];
  if (checkState(pr) === "SUCCESS") return ["Checks passed", "ansi2", "passed"];
  return ["", "dim", "other"];
}

const MARK = { attention: ["✕", "ansi1"], passed: ["✓", "ansi2"], other: ["–", "dim"] };

export default class GitHubInbox extends View {
  init(_props, cx) {
    this.button = props()?.part === "button";
    this.error = "";
    this.loading = false;
    this.folded = { team: true, drafts: true };
    this.tab = "review";
    if (checking()) return;
    if (this.button) cx.timer.every(120000, (cx) => { if (window()?.visible) this.refresh(cx); });
    this.refresh(cx);
  }

  refresh(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const result = await exec("gh", ["api", "graphql", "-f", `query=${QUERY}`]);
        if (result.code !== 0) throw new Error(result.stderr.trim() || "gh failed");
        const { data } = JSON.parse(result.stdout);
        const grouped = Object.fromEntries(SECTIONS.map((s) => [s.id, []]));
        const direct = new Set(data.direct.nodes.map((pr) => pr.url));
        grouped.review = data.direct.nodes;
        grouped.team = data.review.nodes.filter((pr) => !direct.has(pr.url));
        for (const pr of data.mine.nodes) grouped[sectionOf(pr)].push(pr);
        setShared(CACHE, grouped);
        this.error = "";
      } catch (error) {
        this.error = String(error);
      }
      this.loading = false;
      cx.notify();
    });
  }

  async openWorktree(pr) {
    const name = pr.repository.nameWithOwner;
    const repo = (await findClone(name)) ?? (await chooseClone(name));
    if (!repo) return false;
    const branch = await prepareBranch(repo, pr);
    const existing = await checkoutOf(repo, branch);
    if (existing) showCheckout(existing);
    else openOverlay({ mod: "worktree", kind: "dialog", width: 440, height: 260, props: { folder: repo, machine: null, action: "new", branch } });
    return true;
  }

  async review(pr) {
    const folder = await findClone(pr.repository.nameWithOwner);
    run("tab.new", { name: `review #${pr.number}`, ...(folder ? { folder } : {}), argv: ["claude"], task: `/pr-review ${pr.url}` });
    return true;
  }

  act(key, work, cx) {
    if (this.busy) return;
    this.busy = key;
    this.error = "";
    cx.notify();
    cx.spawn(async (cx) => {
      let done = false;
      try { done = await work(); } catch (error) { this.error = String(error); }
      this.busy = null;
      cx.notify();
      if (done) closeOverlay(props().overlay);
    });
  }

  action(id, icon, label, work, t) {
    const busy = this.busy === id;
    const glyph = svg(busy ? "mods/workspace-chrome/spinner.svg" : `mods/gh-inbox/${icon}.svg`).size(14);
    return div().id(id).size(24).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.muted).cursor_pointer()
      .accessibility_label(label).tooltip(label)
      .hover((s) => s.text_color(t.foreground).bg(t.selected))
      .on_click((_e, cx) => this.act(id, work, cx))
      .child(busy ? glyph.spin(900) : glyph);
  }

  row(pr, sectionId, t) {
    const [label, color, group] = status(pr);
    const key = `${sectionId}-${pr.url}`;
    const open = () => { exec("open", [pr.url]); closeOverlay(props().overlay); };
    const mark = MARK[group];
    const hovered = this.hovered === key || this.busy?.endsWith(key);
    return v_flex().id(`card-${key}`).w_full().px(14).py(8).gap(6).flex_none()
      .hover((s) => s.bg(t.hover))
      .on_hover((inside, cx) => {
        if (inside) this.hovered = key;
        else if (this.hovered === key) this.hovered = null;
        cx.notify();
      })
      .child(h_flex().w_full().h(24).gap(10).items_center()
        .child(div().w(14).flex_none().flex().items_center().justify_center().text_size(14)
          .child(mark ? div().text_color(t[mark[1]]).child(mark[0])
            : group === "live" ? svg("mods/workspace-chrome/spinner.svg").size(14).text_color(t.working).spin(900) : ""))
        .child(div().id(`pr-${key}`).flex_1().min_w(0).truncate().text_size(14).text_color(t.foreground).cursor_pointer()
          .on_click(open).child(pr.title))
        .when(hovered, (el) => el
          .child(this.action(`tree-${key}`, "branch", "Open worktree", () => this.openWorktree(pr), t))
          .child(this.action(`review-${key}`, "search", "Review with agent", () => this.review(pr), t)))
        .when(!hovered, (el) => el
          .child(div().flex_none().text_size(11).text_color(t.dim).child(`#${pr.number}`))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(`${age(pr.updatedAt)} ago`))))
      .child(h_flex().id(`meta-${key}`).w_full().pl(24).gap(6).items_center().flex_wrap().cursor_pointer().on_click(open)
        .child(pill(t, { label: pr.headRefName, symbol: "branch", code: true }))
        .when(Boolean(label), (el) => el.child(pill(t, { label, color: t[color] })))
        .child(pill(t, { label: `+${pr.additions}`, color: t.ansi2 }))
        .child(pill(t, { label: `−${pr.deletions}`, color: t.ansi1 })))
      .child(div().pl(24).text_size(11).text_color(t.dim).truncate()
        .child(`${pr.repository.nameWithOwner} · ${pr.author?.login ?? "ghost"}`));
  }

  visible(id) {
    return shared(CACHE)?.[id] ?? [];
  }

  section(s, t) {
    const prs = this.visible(s.id);
    const folded = this.folded[s.id];
    return v_flex().w_full().flex_none()
      .child(section(t, `head-${s.id}`, s.label, prs.length, t[s.color], folded, (_e, cx) => { this.folded[s.id] = !this.folded[s.id]; cx.notify(); }))
      .when(!folded, (el) => el.children(prs.map((pr) => this.row(pr, s.id, t))));
  }

  toggle() {
    const closed = shared(CLOSED);
    if (this.popup) {
      const stillOpen = closed?.id !== this.popup;
      // The press that lands here may already have dismissed the popup as an outside click.
      const closedByThisPress = !stillOpen && closed.at >= this.pressedAt - 250;
      if (stillOpen) closeOverlay(this.popup);
      this.popup = null;
      if (stillOpen || closedByThisPress) return;
    }
    this.popup = openOverlay({ mod: "gh-inbox", kind: "popup", width: 440, height: 580, frame: "none", at: { x: this.pressedX, y: 46 * settings().zoom } });
  }

  async close() {
    if (props()?.overlay) setShared(CLOSED, { id: props().overlay, at: Date.now() });
  }

  // Blocks have a fixed width, so size ours to the button to keep the tab bar spacing even.
  fit(size) {
    const px = Math.ceil(size.width / settings().zoom);
    if (px !== this.width) run("layout.resize", { id: "gh-inbox", px });
    this.width = px;
  }

  renderButton(t) {
    const count = shared(CACHE)?.review.length;
    return h_flex().size_full().items_end().child(h_flex().flex_none().h(36).items_center().child(
      h_flex().id("prs").flex_none().on_size_change((size) => this.fit(size)).h(28).px(9).gap(6).items_center().rounded(7).text_size(12.5).text_color(t.muted)
        .hover((s) => s.bg(t.hover)).cursor_pointer()
        .on_mouse_down("left", (e, cx) => { this.pressedX = e.position.x; this.pressedAt = Date.now(); cx.stop_propagation(); })
        .on_click(() => this.toggle())
        .child(svg("mods/gh-inbox/pr.svg").size(14))
        .child("PRs")
        .when(count > 0, (el) => el.child(div().px(5).rounded(6).bg(t.raised).text_size(11).font_semibold().text_color(t.accent).child(String(count))))
        .when(!!this.error, (el) => el.child(div().text_color(t.ansi1).child("!")))));
  }

  render(cx) {
    const t = theme();
    if (this.button) return this.renderButton(t);
    const data = shared(CACHE);
    const current = TABS.find((x) => x.id === this.tab);
    const total = (ids) => ids.reduce((n, id) => n + (data?.[id]?.length ?? 0), 0);
    const sections = SECTIONS.filter((s) => current.sections.includes(s.id)).map((s) => this.section(s, t));

    return v_flex().size_full().bg(t.background).rounded(10).border(1).border_color(t.border).overflow_hidden()
      .child(h_flex().w_full().h(38).flex_none().px(14).gap(8).items_center()
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Pull requests"))
        .child(div().flex_1())
        .child(div().id("open-inbox").text_size(11).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
          .on_click(() => { exec("open", ["https://github.com/pulls/inbox"]); }).child("GitHub ↗"))
        .child(div().id("reload").size(26).flex_none().flex().items_center().justify_center().rounded(7).border_1().border_color(t.border)
          .text_size(13).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.refresh(cx)).child(this.loading ? svg("mods/workspace-chrome/spinner.svg").size(12).spin(900) : "⟳")))
      .child(h_flex().w_full().h(40).flex_none().px(10).gap(4).items_center().border_b(1).border_color(t.border)
        .children(TABS.map((x) => tab(t, `tab-${x.id}`, x.label, data ? total(x.sections) : null, this.tab === x.id,
          (cx) => { this.tab = x.id; cx.notify(); }))))
      .child(v_flex().id("sections").w_full().flex_1().min_h(0).overflow_y_scrollbar().pb(8)
        .children(sections)
        .when(data && !sections.length, (el) => el.child(div().p(24).text_size(13).text_color(t.foreground).child("Nothing here."))))
      .when(!!this.error, (el) => el.child(div().w_full().flex_none().px(14).py(6).border_t(1).border_color(t.border).text_size(11).text_color(t.blocked).truncate().child(this.error)));
  }
}
