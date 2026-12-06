# herdr-markupboy

Herdr's default layout with a GitHub pull request inbox in the tab bar and a key for making worktrees.

![herdr-markupboy](preview.png)

## What you see

- Left: a 268px sidebar (44 to 480) with a 46px search row, Spaces and Agents in equal shares (at least 90px each), and a 32px footer.
- Top of the work area: a 46px row with the tabs, Files and Changes, then a 92px **PRs** button with the PR icon and a count badge (`raised` background, `accent` text). A red `!` shows when the last refresh failed.
- Below: one sheet with 11px corners on `chrome`, 8px from the right and bottom. Panes have a 32px header and a 15% veil when not focused. Files and Changes open beside them in a 368px panel (280 to 900), hidden at first.
- The PRs popup is 440 by 580, `chrome`, 12px radius, 1px `border`: a "Pull requests" head with Refresh and GitHub links, then foldable sections: Needs your review (`accent`), Needs your teams' review (`ansi6`, folded at first), Drafts (`dim`, folded at first), Waiting for reviews or checks (`ansi3`), Needs action (`ansi1`), Ready to merge (`ansi2`). Each heading has a count.
- Each pull request is a card: title, then repo, number, author, age, check or review state, additions and deletions.

## How it behaves

- Agent statuses (working, blocked, done, idle) look and sort as in Herdr's shipped sidebar. The layout doesn't change them.
- Clicking **PRs** opens the popup under the pointer, and clicking it again closes it.
- Clicking a card opens the pull request in the browser. Hovering it shows Open worktree and Review with agent, with a spinner while working.
- Needs your review holds direct requests; team-only requests go in the next section. The badge counts direct requests.
- Your own pull requests: drafts go to Drafts; changes requested, conflicts or failed checks to Needs action; approved with no pending checks to Ready to merge; the rest to Waiting.
- `cmd-shift-g` opens the New worktree dialog for the focused space.

## Built from

- `layouts/markupboy.json`: a clone of `main`. The tabs block became a row holding `markupboy-tabs` and `gh-inbox` with `props: {part: "button"}`, both `window_drag`. Theme `dracula-pro`.
- `mods/markupboy-tabs`: a copy of `sheet-tabs` with no right padding, so Changes and PRs are spaced like Files and Changes.
- Shipped mods: `sheet-side`, `sheet-pane`, `files`, `changes`, `worktree`.
- `mods/gh-inbox`: `main.js` is both the button and the popup; `repo.js` finds clones and prepares branches. It runs `gh api graphql`, `git` and `open`, and keeps results and chosen clone folders in shared state.
- Open worktree opens `worktree` as a dialog with `{folder, machine: null, action: "new", branch}`, or goes to the space already showing that checkout.
- Review with agent runs `tab.new` with `argv: ["claude"]` and the task `/pr-review <url>`.
- `mods/worktree-key`: a 1px popup that opens `worktree` with `{space, action: "new"}` and closes itself. Bound as `"cmd-shift-g": "mod.open:worktree-key"`.

## Watch out

- A press on the PRs button can dismiss the popup as an outside click before the click arrives. Remember when it closed so the same press doesn't reopen it.
- Fork pull requests use a local `pr-<number>` branch, so they can't collide with `main`.
- Clones are only looked for in `~/code` and open spaces' folders.
- Local machine and github.com only. Needs `gh` signed in, macOS `open`, and a `/pr-review` skill for reviews.
- The Dracula PRO theme isn't included.
- The popup sits 46px (times zoom) from the top, matching the tab row's height.

## Done when

- The badge matches the number of pull requests directly requesting your review.
- Clicking PRs twice opens and then closes the popup.
- Open worktree on a pull request shows its branch in a worktree, and a second time goes to the same space.
- `cmd-shift-g` opens New worktree for the focused space.
- `herdr-app check mods/gh-inbox` and `herdr-app check mods/worktree-key` pass.
