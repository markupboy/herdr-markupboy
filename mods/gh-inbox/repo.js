import { exec, panes, pickFolder, run, setShared, shared, spaces } from "herdr";

const REPOS = "gh-inbox.repos";
const SCAN = 'for d in "$HOME"/code/* "$@"; do [ -e "$d/.git" ] && printf "%s\\n" "$d"; done; true';

async function git(cwd, args) {
  return exec("git", args, { cwd, timeout: 600000 });
}

async function must(cwd, args) {
  const r = await git(cwd, args);
  if (r.code !== 0) throw new Error(r.stderr.trim() || `git ${args[0]} failed`);
  return r.stdout.trim();
}

async function isCloneOf(folder, name) {
  try {
    const r = await git(folder, ["remote", "get-url", "origin"]);
    const url = r.stdout.trim().toLowerCase().replace(/\/$/, "").replace(/\.git$/, "");
    return r.code === 0 && url.includes("github.com") && url.replace(/:/g, "/").endsWith(`/${name.toLowerCase()}`);
  } catch {
    return false;
  }
}

export async function findClone(name) {
  const saved = shared(REPOS)?.[name];
  if (saved && (await isCloneOf(saved, name))) return saved;
  const open = spaces().filter((s) => !s.machine && s.folder).map((s) => s.folder);
  const found = await exec("sh", ["-c", SCAN, "sh", ...open]);
  for (const folder of found.stdout.split("\n").filter(Boolean)) {
    if (await isCloneOf(folder, name)) return folder;
  }
  return null;
}

export async function chooseClone(name) {
  const folder = await pickFolder({ prompt: `Choose your clone of ${name}` });
  if (!folder) return null;
  if (!(await isCloneOf(folder, name))) throw new Error(`${folder} is not a clone of ${name}.`);
  setShared(REPOS, { ...shared(REPOS), [name]: folder });
  return folder;
}

export async function prepareBranch(repo, pr) {
  // A fork's branch name can collide with a local one such as main.
  const branch = pr.isCrossRepository ? `pr-${pr.number}` : pr.headRefName;
  if ((await git(repo, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`])).code === 0) return branch;
  if (pr.isCrossRepository) {
    await must(repo, ["fetch", "origin", `pull/${pr.number}/head:${branch}`]);
  } else {
    await must(repo, ["fetch", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`]);
    await must(repo, ["branch", "--track", branch, `origin/${branch}`]);
  }
  return branch;
}

export async function checkoutOf(repo, branch) {
  const list = await must(repo, ["worktree", "list", "--porcelain"]);
  const block = list.split(/\n\n+/).map((b) => b.split("\n")).find((lines) => lines.includes(`branch refs/heads/${branch}`));
  return block?.[0].replace(/^worktree /, "") ?? null;
}

export function showCheckout(path) {
  const space = spaces().find((s) => !s.machine && (s.folder === path || panes().some((p) => p.cwd === path && s.tabs.some((t) => t.id === p.tab))));
  if (space) run("space.select", { id: space.id });
  else run("space.new", { folder: path, machine: "" });
}
