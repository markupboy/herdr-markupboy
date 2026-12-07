import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { checking, closeOverlay, exec, openOverlay, props, run, setShared, settings, shared, theme, window } from "herdr";
import { pill, section, tab } from "./ui.js";

const KEY = "linear-triage.key";
const CACHE = "linear-triage.data";
const CLOSED = "linear-triage.closed";
const TEAM = "linear-triage.team";

const FIELDS = `identifier title url priority updatedAt createdAt
  state { name type color }
  team { key }
  assignee { name }
  creator { name }
  labels { nodes { name color } }
  project { name }`;

const query = (withTriage) => `
query${withTriage ? "($team: String!)" : ""} {
  teams(first: 100) { nodes { key name } }
  viewer { assignedIssues(first: 100, orderBy: updatedAt, filter: { state: { type: { nin: ["completed", "canceled"] } } }) { nodes { ${FIELDS} } } }
  ${withTriage ? `triage: issues(first: 50, orderBy: createdAt, filter: { team: { key: { eq: $team } }, state: { type: { eq: "triage" } } }) { nodes { ${FIELDS} } }` : ""}
}`;

const SECTIONS = [
  { id: "started", label: "In progress", color: "ansi3" },
  { id: "unstarted", label: "Todo", color: "accent" },
  { id: "triage", label: "In triage", color: "ansi5" },
  { id: "backlog", label: "Backlog", color: "dim" },
  { id: "queue", label: "Triage queue", color: "ansi5" },
];

const TABS = [
  { id: "mine", label: "My issues", sections: ["started", "unstarted", "triage", "backlog"] },
  { id: "triage", label: "Triage", sections: ["queue"] },
];

const PRIORITY = {
  1: ["Urgent", "ansi1"],
  2: ["High", "ansi3"],
  3: ["Medium", "muted"],
  4: ["Low", "dim"],
};

function age(iso) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}

export default class LinearTriage extends View {
  init(_props, cx) {
    this.button = props()?.part === "button";
    this.error = "";
    this.loading = false;
    this.folded = { backlog: true };
    this.tab = "mine";
    this.picking = false;
    if (!this.button) this.initKeyInput();
    if (checking()) return;
    if (this.button) cx.timer.every(120000, (cx) => { if (window()?.visible) this.refresh(cx); });
    this.refresh(cx);
  }

  initKeyInput() {
    this.keyInput = InputState.new({ placeholder: "lin_api_…" });
    this.keyInput.set_masked(true);
    this.keyInput.on("submit", (_e, cx) => this.connect(cx));
    this.keyFocused = false;
    this.keyInput.on("focus", (_e, cx) => { this.keyFocused = true; cx.notify(); });
    this.keyInput.on("blur", (_e, cx) => { this.keyFocused = false; cx.notify(); });
  }

  connect(cx) {
    const key = this.keyInput.value().trim();
    if (!key) return;
    this.keyInput.set_value("");
    setShared(KEY, key);
    this.refresh(cx);
  }

  disconnect(cx) {
    setShared(KEY, null);
    setShared(CACHE, null);
    this.picking = false;
    this.error = "";
    cx.notify();
  }

  refresh(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const key = shared(KEY);
        if (!key) {
          this.loading = false;
          cx.notify();
          return;
        }
        const res = await fetch("https://api.linear.app/graphql", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: key },
          body: JSON.stringify({ query: query(Boolean(shared(TEAM))), variables: shared(TEAM) ? { team: shared(TEAM) } : {} }),
        });
        const body = await res.json();
        if (body.errors?.length) throw new Error(body.errors[0].message);
        if (!res.ok) throw new Error(`Linear returned ${res.status}`);
        const grouped = Object.fromEntries(SECTIONS.map((s) => [s.id, []]));
        for (const issue of body.data.viewer.assignedIssues.nodes) (grouped[issue.state.type] ?? grouped.backlog).push(issue);
        grouped.queue = body.data.triage?.nodes ?? [];
        const teams = body.data.teams.nodes;
        grouped.teams = teams;
        // With a single team there is nothing to choose.
        if (!shared(TEAM) && teams.length === 1) {
          setShared(TEAM, teams[0].key);
          this.loading = false;
          this.refresh(cx);
          return;
        }
        setShared(CACHE, grouped);
        this.error = "";
      } catch (error) {
        this.error = String(error.message ?? error);
      }
      this.loading = false;
      cx.notify();
    });
  }

  row(issue, sectionId, t) {
    const key = `${sectionId}-${issue.identifier}`;
    const open = () => { exec("open", [issue.url]); closeOverlay(props().overlay); };
    const priority = PRIORITY[issue.priority];
    const labels = issue.labels.nodes.slice(0, 3);
    const who = sectionId === "queue" ? issue.creator?.name : issue.assignee?.name;
    return v_flex().id(`card-${key}`).w_full().px(14).py(8).gap(6).flex_none().cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click(open)
      .child(h_flex().w_full().h(24).gap(10).items_center()
        .child(div().w(14).flex_none().flex().items_center().justify_center().text_size(14).text_color(issue.state.color).child("●"))
        .child(div().flex_1().min_w(0).truncate().text_size(14).text_color(t.foreground).child(issue.title))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(issue.identifier))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(`${age(sectionId === "queue" ? issue.createdAt : issue.updatedAt)} ago`)))
      .child(h_flex().w_full().pl(24).gap(6).items_center().flex_wrap()
        .child(pill(t, { label: issue.state.name, color: issue.state.color }))
        .when(Boolean(priority), (el) => el.child(pill(t, { label: priority[0], color: t[priority[1]] })))
        .children(labels.map((l) => pill(t, { label: l.name, color: l.color })))
        .when(Boolean(issue.project), (el) => el.child(pill(t, { label: issue.project.name }))))
      .child(div().pl(24).text_size(11).text_color(t.dim).truncate()
        .child(who ? `${issue.team.key} · ${who}` : issue.team.key));
  }

  section(s, t) {
    const issues = shared(CACHE)?.[s.id] ?? [];
    if (!issues.length) return null;
    const folded = this.folded[s.id];
    return v_flex().w_full().flex_none()
      .child(section(t, `head-${s.id}`, s.label, issues.length, t[s.color], folded, (_e, cx) => { this.folded[s.id] = !this.folded[s.id]; cx.notify(); }))
      .when(!folded, (el) => el.children(issues.map((issue) => this.row(issue, s.id, t))));
  }

  pick(key, cx) {
    setShared(TEAM, key);
    this.picking = false;
    this.refresh(cx);
  }

  picker(t) {
    const teams = shared(CACHE)?.teams ?? [];
    return v_flex().w_full().flex_none().px(10).py(6).gap(2).border_b(1).border_color(t.border)
      .children(teams.map((team) => {
        const active = team.key === shared(TEAM);
        return h_flex().id(`team-${team.key}`).h(28).px(8).gap(8).items_center().rounded(6).cursor_pointer()
          .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.pick(team.key, cx))
          .child(div().w(10).flex_none().text_size(11).text_color(t.accent).child(active ? "✓" : ""))
          .child(div().flex_none().text_size(12).font_semibold().text_color(t.foreground).child(team.key))
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(team.name));
      }))
      .when(!teams.length, (el) => el.child(div().p(8).text_size(12).text_color(t.muted).child("No teams loaded yet.")))
      .child(div().id("disconnect").h(28).px(8).flex().items_center().rounded(6).text_size(12).text_color(t.muted).cursor_pointer()
        .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.disconnect(cx)).child("Remove API key"));
  }

  connectForm(t) {
    return v_flex().w_full().flex_1().p(20).gap(10)
      .child(div().text_size(14).font_semibold().text_color(t.foreground).child("Connect Linear"))
      .child(div().text_size(12).text_color(t.muted).child("Paste a personal API key. It is stored unencrypted in Herdr's shared.json."))
      .child(div().id("create-key").text_size(12).text_color(t.accent).cursor_pointer()
        .on_click(() => { exec("open", ["https://linear.app/settings/account/security"]); })
        .child("Create a key in Linear ↗"))
      .child(Input.new(this.keyInput).w_full().h(34).px(10).rounded(8).border_1().border_color(this.keyFocused ? t.accent : t.input)
        .bg(t.background).text_size(12.5).text_color(t.foreground))
      .child(h_flex().id("connect").h(32).px(14).items_center().justify_center().rounded(8).bg(t.solid).text_color(t.solid_foreground)
        .text_size(12.5).font_medium().cursor_pointer().hover((s) => s.opacity(0.88))
        .on_click((_e, cx) => this.connect(cx)).child("Connect"));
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
    this.popup = openOverlay({ mod: "linear-triage", kind: "popup", width: 440, height: 580, frame: "none", at: { x: this.pressedX, y: 46 * settings().zoom } });
  }

  async close() {
    if (props()?.overlay) setShared(CLOSED, { id: props().overlay, at: Date.now() });
  }

  // Blocks have a fixed width, so size ours to the button to keep the tab bar spacing even.
  fit(size) {
    const px = Math.ceil(size.width / settings().zoom);
    if (px !== this.width) run("layout.resize", { id: "linear-triage", px });
    this.width = px;
  }

  renderButton(t) {
    const count = shared(CACHE)?.queue.length;
    return h_flex().size_full().items_end().child(h_flex().flex_none().h(36).items_center().child(
      h_flex().id("linear").flex_none().on_size_change((size) => this.fit(size)).h(28).px(9).gap(6).items_center().rounded(7).text_size(12.5).text_color(t.muted)
        .hover((s) => s.bg(t.hover)).cursor_pointer()
        .on_mouse_down("left", (e, cx) => { this.pressedX = e.position.x; this.pressedAt = Date.now(); cx.stop_propagation(); })
        .on_click(() => this.toggle())
        .child(svg("mods/linear-triage/linear.svg").size(14))
        .child("Linear")
        .when(count > 0, (el) => el.child(div().px(5).rounded(6).bg(t.raised).text_size(11).font_semibold().text_color(t.accent).child(String(count))))
        .when(!!this.error, (el) => el.child(div().text_color(t.ansi1).child("!")))));
  }

  render(cx) {
    const t = theme();
    if (this.button) return this.renderButton(t);
    const data = shared(CACHE);
    if (!shared(KEY)) {
      return v_flex().size_full().bg(t.background).rounded(10).border(1).border_color(t.border).overflow_hidden()
        .child(this.connectForm(t));
    }
    const current = TABS.find((x) => x.id === this.tab);
    const total = (ids) => ids.reduce((n, id) => n + (data?.[id]?.length ?? 0), 0);
    const sections = SECTIONS.filter((s) => current.sections.includes(s.id)).map((s) => this.section(s, t)).filter(Boolean);

    return v_flex().size_full().bg(t.background).rounded(10).border(1).border_color(t.border).overflow_hidden()
      .child(h_flex().w_full().h(38).flex_none().px(14).gap(8).items_center()
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Linear"))
        .child(h_flex().id("team").h(22).px(8).gap(4).items_center().rounded(6).border_1().border_color(t.border)
          .text_size(11).text_color(shared(TEAM) ? t.muted : t.accent).cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { this.picking = !this.picking; cx.notify(); })
          .child(shared(TEAM) ?? "Choose team").child(div().text_size(9).text_color(t.dim).child("▾")))
        .child(div().flex_1())
        .child(div().id("open-linear").text_size(11).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
          .on_click(() => { exec("open", ["https://linear.app"]); }).child("Linear ↗"))
        .child(div().id("reload").size(26).flex_none().flex().items_center().justify_center().rounded(7).border_1().border_color(t.border)
          .text_size(13).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.refresh(cx)).child(this.loading ? svg("mods/workspace-chrome/spinner.svg").size(12).spin(900) : "⟳")))
      .child(h_flex().w_full().h(40).flex_none().px(10).gap(4).items_center().border_b(1).border_color(t.border)
        .children(TABS.map((x) => tab(t, `tab-${x.id}`, x.label, data ? total(x.sections) : null, this.tab === x.id,
          (cx) => { this.tab = x.id; cx.notify(); }))))
      .when(this.picking, (el) => el.child(this.picker(t)))
      .child(v_flex().id("sections").w_full().flex_1().min_h(0).overflow_y_scrollbar().pb(8)
        .children(sections)
        .when(data && !sections.length, (el) => el.child(div().p(24).text_size(13).text_color(t.foreground)
          .child(this.tab === "triage" && !shared(TEAM) ? "Choose a team to see its triage queue." : "Nothing here."))))
      .when(!!this.error, (el) => el.child(div().w_full().flex_none().px(14).py(6).border_t(1).border_color(t.border).text_size(11).text_color(t.blocked).truncate().child(this.error)));
  }
}
