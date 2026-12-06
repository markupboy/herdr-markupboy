# herdr-markupboy

My layout for [Herdr App](https://herdr.dev): the default layout plus a GitHub pull request inbox in the tab bar and a shortcut for new worktrees.

![herdr-markupboy](preview.png)

## Features

- **PRs button** at the right of the tab bar, with a count of pull requests waiting for your review.
- **Pull request inbox**: your review requests, your teams' review requests, and your own pull requests grouped into Drafts, Waiting, Needs action and Ready to merge. Click one to open it on GitHub.
- **Open worktree**: on a pull request row, fetch its branch and open it as a worktree.
- **Review with agent**: on a pull request row, start Claude Code in a new tab with `/pr-review <url>`.
- **New worktree** from the keyboard with `cmd-shift-g`.

## Requirements

- macOS
- [GitHub CLI](https://cli.github.com) (`gh`), signed in
- `git`
- Claude Code with a `/pr-review` skill, for **Review with agent**
- The Dracula PRO theme saved as `themes/dracula-pro.json`. It's a paid theme, so it isn't included. You can also change `theme` in the layout.

## Install

Copy these into `~/.config/herdr-app/`:

- `layouts/markupboy.json` and `layouts/markupboy.svg`
- `mods/gh-inbox/`, `mods/markupboy-tabs/` and `mods/worktree-key/`

Add `"cmd-shift-g": "mod.open:worktree-key"` to the `global` section of your `keys.json`, then run:

```sh
herdr-app do layout.switch --name markupboy
```

`keys.json` and `settings.json` here are my full personal files. Merge from them rather than replacing yours. `settings.json` expects the Operator Mono font.

## What it runs

- `gh api graphql`, read-only, to list pull requests. The button refreshes every two minutes while the window is visible.
- `git` in your clones, to check their `origin`, fetch a pull request's branch, create a local branch and list worktrees. Clones are looked for in `~/code` and in open spaces' folders, otherwise you're asked to pick one.
- `open`, to open pull requests in the browser.

## Credits and license

MIT, see [LICENSE](LICENSE). `layouts/markupboy.json` starts from Herdr App's shipped `main` layout, `mods/markupboy-tabs` is a lightly changed copy of its `sheet-tabs` mod, and `layouts/markupboy.svg` is a copy of its `sheet-tabs` preview. Those parts remain under Herdr App's Apache-2.0 license.
