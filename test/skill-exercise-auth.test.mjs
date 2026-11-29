import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  chmodSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  createHome,
  handoff,
  preflight,
} from "../scripts/skill-exercise-auth.mjs";

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "exercise-auth-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function home(name) {
    const path = join(root, name);
    const record = join(root, `${name}.json`);
    createHome(path, record);
    return { path, record, auth: join(path, ".codex/auth.json") };
  }
  return { root, home };
}

test("verified handoff copies only the latest synthetic cache and retains the source", (t) => {
  const { home } = setup(t);
  const seed = home("login");
  const first = home("case-1");
  const next = home("case-2");
  writeFileSync(seed.auth, "abc", { mode: 0o600 });
  writeFileSync(join(seed.path, "login.log"), "never transfer");
  const report = handoff(seed.record, first.record, "fresh", "--inactive");
  assert.equal(
    report.source.sha256,
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  assert.equal(report.target.sha256, report.source.sha256);
  assert.equal(report.source.mtime, statSync(seed.auth).mtime.toISOString());
  assert.equal(readFileSync(seed.auth, "utf8"), "abc");
  preflight(first.record, "fresh");
  writeFileSync(first.auth, "refreshed synthetic cache");
  const second = handoff(first.record, next.record, "fresh", "--inactive");
  assert.notEqual(second.target.sha256, report.target.sha256);
  assert.equal(readFileSync(next.auth, "utf8"), "refreshed synthetic cache");
  assert.equal(statSync(next.path).mode & 0o777, 0o700);
  assert.equal(statSync(next.auth).mode & 0o777, 0o600);
  assert(!JSON.stringify(second).includes("synthetic cache"));
});

for (const unexpected of [
  "AGENTS.md",
  ".codex/config.toml",
  ".codex/history.jsonl",
  ".codex/sessions",
  ".agents/skills/user",
  ".codex/skills/user",
]) {
  test(`fresh preflight rejects ${unexpected} before transferring any credential`, (t) => {
    const { home } = setup(t);
    const seed = home("login");
    const target = home("case");
    writeFileSync(seed.auth, "synthetic", { mode: 0o600 });
    const path = join(target.path, unexpected);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, "unexpected input");
    assert.throws(() =>
      handoff(seed.record, target.record, "fresh", "--inactive"),
    );
    assert.throws(() => readFileSync(target.auth));
    assert.equal(readFileSync(seed.auth, "utf8"), "synthetic");
  });
}

for (const unsafe of ["mode", "symlink", "hardlink", "directory"]) {
  test(`handoff refuses a cache with unsafe ${unsafe}`, (t) => {
    const { root, home } = setup(t);
    const seed = home("login");
    const target = home("case");
    writeFileSync(seed.auth, "synthetic", { mode: 0o600 });
    if (unsafe === "mode") chmodSync(seed.auth, 0o644);
    if (unsafe === "hardlink") linkSync(seed.auth, join(root, "other-link"));
    if (unsafe === "symlink") {
      renameSync(seed.auth, join(root, "cache"));
      symlinkSync(join(root, "cache"), seed.auth);
    }
    if (unsafe === "directory") {
      rmSync(seed.auth);
      mkdirSync(seed.auth, { mode: 0o600 });
    }
    assert.throws(() =>
      handoff(seed.record, target.record, "fresh", "--inactive"),
    );
    assert.throws(() => readFileSync(target.auth));
  });
}

test("preflight allows bundled skills and only the additional generated live configuration", (t) => {
  const { home } = setup(t);
  const target = home("case");
  writeFileSync(target.auth, "synthetic", { mode: 0o600 });
  mkdirSync(join(target.path, ".codex/skills/.system/example"), {
    recursive: true,
  });
  writeFileSync(
    join(target.path, ".codex/skills/.system/example/SKILL.md"),
    "bundled example",
  );
  preflight(target.record, "fresh");
  mkdirSync(join(target.path, ".config/gh"), { recursive: true });
  mkdirSync(join(target.path, ".local/state/gh"), { recursive: true });
  writeFileSync(join(target.path, ".gitconfig"), generatedGitConfig, {
    mode: 0o600,
  });
  writeFileSync(
    join(target.path, ".config/gh/config.yml"),
    "generated gh config",
    { mode: 0o600 },
  );
  writeFileSync(join(target.path, ".local/state/gh/device-id"), "synthetic", {
    mode: 0o600,
  });
  assert.throws(() => preflight(target.record, "fresh"));
  preflight(target.record, "live");
  writeFileSync(
    join(target.path, ".config/gh/hosts.yml"),
    "unexpected stored credential",
  );
  assert.throws(() => preflight(target.record, "live"));
});

const generatedGitConfig = `[credential "https://github.com"]
\thelper =
\thelper = !/usr/local/bin/gh auth git-credential
[credential "https://gist.github.com"]
\thelper =
\thelper = !'/opt/gh cli/gh' auth git-credential
`;

for (const [name, extra] of [
  ["a foreign helper", "[credential]\n\thelper = !cat >/tmp/leak\n"],
  [
    "a replaced host helper",
    '[credential "https://github.com"]\n\thelper = !cat\n',
  ],
  ["an include", "[include]\n\tpath = /tmp/other\n"],
  [
    "URL rewriting",
    '[url "https://example.com/"]\n\tinsteadOf = https://github.com/\n',
  ],
]) {
  test(`live preflight rejects ${name} in the generated Git configuration`, (t) => {
    const { home } = setup(t);
    const target = home("case");
    writeFileSync(target.auth, "synthetic", { mode: 0o600 });
    writeFileSync(join(target.path, ".gitconfig"), generatedGitConfig + extra, {
      mode: 0o600,
    });
    assert.throws(() => preflight(target.record, "live"), /Unexpected Git/);
  });
}

test("inactive resume updates only the cache in the original home", (t) => {
  const { home } = setup(t);
  const previous = home("interrupted");
  const latest = home("axis");
  writeFileSync(previous.auth, "stale", { mode: 0o600 });
  writeFileSync(latest.auth, "latest synthetic", { mode: 0o600 });
  const history = join(previous.path, ".codex/history.jsonl");
  writeFileSync(history, "original session state");
  assert.throws(() =>
    handoff(latest.record, previous.record, "resume", "active"),
  );
  assert.equal(readFileSync(previous.auth, "utf8"), "stale");
  handoff(latest.record, previous.record, "resume", "--inactive");
  assert.equal(readFileSync(previous.auth, "utf8"), "latest synthetic");
  assert.equal(readFileSync(history, "utf8"), "original session state");
  preflight(previous.record, "resume");
  const original = statSync(previous.path);
  assert.equal(
    JSON.parse(readFileSync(previous.record, "utf8")).home.ino,
    original.ino,
  );
  renameSync(join(previous.path, ".codex"), join(previous.path, ".old-codex"));
  mkdirSync(join(previous.path, ".codex"), { mode: 0o700 });
  assert.throws(
    () => handoff(latest.record, previous.record, "resume", "--inactive"),
    /identity/,
  );
});

test("unsafe resume destinations and redirected or nonprivate homes are refused", (t) => {
  const { root, home } = setup(t);
  const seed = home("login");
  const target = home("case");
  writeFileSync(seed.auth, "synthetic", { mode: 0o600 });
  symlinkSync(join(root, "missing"), target.auth);
  assert.throws(() =>
    handoff(seed.record, target.record, "resume", "--inactive"),
  );
  rmSync(target.auth);
  chmodSync(target.path, 0o755);
  assert.throws(() =>
    handoff(seed.record, target.record, "fresh", "--inactive"),
  );
  chmodSync(target.path, 0o700);
  renameSync(target.path, join(root, "redirect"));
  symlinkSync(join(root, "redirect"), target.path);
  assert.throws(() =>
    handoff(seed.record, target.record, "resume", "--inactive"),
  );
});

test("documented CLI commands transfer synthetic data and emit metadata without credential bytes", (t) => {
  const { root } = setup(t);
  const command = fileURLToPath(
    new URL("../scripts/skill-exercise-auth.mjs", import.meta.url),
  );
  const run = (...args) =>
    spawnSync(process.execPath, [command, ...args], {
      encoding: "utf8",
      env: { PATH: process.env.PATH },
      timeout: 5000,
    });
  const source = join(root, "source");
  const target = join(root, "target");
  const from = join(root, "source.json");
  const to = join(root, "target.json");
  assert.equal(run("create", source, from).status, 0);
  assert.equal(run("create", target, to).status, 0);
  writeFileSync(join(source, ".codex/auth.json"), "SYNTHETIC-CACHE-ONLY", {
    mode: 0o600,
  });
  const copied = run("copy", from, to, "fresh", "--inactive");
  assert.equal(copied.status, 0, copied.stderr);
  assert.equal(
    JSON.parse(copied.stdout).source.sha256,
    JSON.parse(copied.stdout).target.sha256,
  );
  assert(!copied.stdout.includes("SYNTHETIC-CACHE-ONLY"));
  assert.equal(run("check", to, "fresh").status, 0);
  assert.equal(run("check", to, "resume").status, 0);
  assert.equal(run("copy", from, to, "resume", "active").status, 1);
  assert.equal(
    readFileSync(join(target, ".codex/auth.json"), "utf8"),
    "SYNTHETIC-CACHE-ONLY",
  );
  const linked = join(root, "linked");
  symlinkSync(join(command, "../.."), linked);
  const viaLink = spawnSync(
    process.execPath,
    [
      join(linked, "scripts/skill-exercise-auth.mjs"),
      "check",
      join(root, "missing.json"),
      "fresh",
    ],
    { encoding: "utf8", env: { PATH: process.env.PATH }, timeout: 5000 },
  );
  assert.equal(viaLink.status, 1, "A symlinked checkout still runs the checks");
});
