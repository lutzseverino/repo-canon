// Executable examples for docs/development/skill-exercises.md, not a login broker.
// Value owners: operator (homes, credential, retention); harness (cache format).
// Seam (deferred): alternate harness cache storage; consumers: 1; extract at 3.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  constants,
  closeSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { executedAsScript } from "../vendor/repo-canon/validate.mjs";

function properties(path, directory = false) {
  const stat = lstatSync(path);
  assert(
    directory ? stat.isDirectory() : stat.isFile(),
    `Unsafe type: ${path}`,
  );
  assert.equal(stat.uid, process.getuid(), `Unexpected owner: ${path}`);
  assert.equal(
    stat.mode & 0o7777,
    directory ? 0o700 : 0o600,
    `Unsafe mode: ${path}`,
  );
  if (!directory) assert.equal(stat.nlink, 1, `Linked file: ${path}`);
  assert.equal(realpathSync(path), resolve(path), `Redirected path: ${path}`);
  return { path: resolve(path), dev: stat.dev, ino: stat.ino };
}

function identity(home) {
  return {
    home: properties(home, true),
    codex: properties(join(home, ".codex"), true),
  };
}

function load(record) {
  properties(record);
  const saved = JSON.parse(readFileSync(record, "utf8"));
  assert.deepEqual(
    identity(saved.home.path),
    saved,
    "Home identity changed; stop resume",
  );
  return saved;
}

export function createHome(home, record) {
  assert(!existsSync(home), "A new case needs a new home");
  assert(
    !resolve(record).startsWith(`${resolve(home)}/`),
    "Keep identity outside home",
  );
  mkdirSync(home, { mode: 0o700 });
  mkdirSync(join(home, ".codex"), { mode: 0o700 });
  writeFileSync(record, JSON.stringify(identity(home)), {
    flag: "wx",
    mode: 0o600,
  });
}

function inspect(record, phase, requireCache = true) {
  assert(["fresh", "live"].includes(phase), "Expected fresh or live preflight");
  const { home, codex } = load(record);
  const directories = new Set([
    ".codex",
    ".codex/skills",
    ".codex/skills/.system",
  ]);
  const files = new Set([".codex/auth.json"]);
  if (phase === "live") {
    for (const path of [
      ".config",
      ".config/gh",
      ".local",
      ".local/state",
      ".local/state/gh",
    ])
      directories.add(path);
    for (const path of [
      ".gitconfig",
      ".config/gh/config.yml",
      ".local/state/gh/device-id",
    ])
      files.add(path);
  }
  function visit(relative = "") {
    for (const name of readdirSync(join(home.path, relative))) {
      const child = relative ? `${relative}/${name}` : name;
      const path = join(home.path, child);
      const stat = lstatSync(path);
      const bundled = child.startsWith(".codex/skills/.system/");
      assert(!stat.isSymbolicLink(), `Linked home content: ${child}`);
      assert.equal(stat.uid, process.getuid(), `Unexpected owner: ${child}`);
      if (stat.isDirectory()) {
        assert(
          directories.has(child) || bundled,
          `Unexpected directory: ${child}`,
        );
        visit(child);
      } else {
        assert(files.has(child) || bundled, `Unexpected file: ${child}`);
        assert(stat.isFile() && stat.nlink === 1, `Unsafe file: ${child}`);
        if (!bundled) properties(path);
      }
    }
  }
  visit();
  if (phase === "live") generatedGitConfig(join(home.path, ".gitconfig"));
  if (requireCache) properties(join(codex.path, "auth.json"));
  return { home, codex };
}

// Only the helpers `gh auth setup-git` writes: a chain reset, then gh itself.
function generatedGitConfig(path) {
  if (!existsSync(path)) return;
  const entries = execFileSync(
    "git",
    ["config", "--file", path, "--null", "--list"],
    {
      encoding: "utf8",
      env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1" },
    },
  );
  for (const entry of entries.split("\0").filter(Boolean)) {
    const [key, value = ""] = entry.split(/\n(.*)/s);
    assert(
      /^credential\.https:\/\/(gist\.)?github\.com\.helper$/.test(key),
      `Unexpected Git configuration: ${key}`,
    );
    const helper = /^!(?:'([^']+)'|(\S+)) auth git-credential$/.exec(value);
    assert(
      value === "" ||
        ["gh", "gh.exe"].includes(basename(helper?.[1] ?? helper?.[2] ?? "")),
      `Unexpected Git credential helper: ${key}`,
    );
  }
}

export function preflight(record, phase) {
  if (phase === "resume") {
    const saved = load(record);
    properties(join(saved.codex.path, "auth.json"));
    return saved;
  }
  return inspect(record, phase);
}

function cache(path) {
  properties(path);
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = fstatSync(fd);
    assert(stat.isFile() && stat.nlink === 1 && (stat.mode & 0o7777) === 0o600);
    const bytes = readFileSync(fd);
    return {
      bytes,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      mtime: stat.mtime.toISOString(),
    };
  } finally {
    closeSync(fd);
  }
}

export function handoff(sourceRecord, targetRecord, phase, inactive) {
  assert.equal(
    inactive,
    "--inactive",
    "Wait for every refresher to exit before handoff",
  );
  assert(
    ["fresh", "resume"].includes(phase),
    "Expected fresh or resume handoff",
  );
  const source = load(sourceRecord);
  const target =
    phase === "fresh"
      ? inspect(targetRecord, "fresh", false)
      : load(targetRecord);
  assert.notEqual(
    source.home.path,
    target.home.path,
    "Handoff needs distinct homes",
  );
  const from = join(source.codex.path, "auth.json");
  const to = join(target.codex.path, "auth.json");
  if (lstatSync(to, { throwIfNoEntry: false })) properties(to);
  const input = cache(from);
  const temporary = `${to}.handoff`;
  // Exclusive creation refuses leftovers. The source survives every failed copy.
  writeFileSync(temporary, input.bytes, { flag: "wx", mode: 0o600 });
  try {
    assert.equal(
      cache(temporary).sha256,
      input.sha256,
      "Copy verification failed",
    );
    renameSync(temporary, to);
    const output = cache(to);
    assert.equal(
      output.sha256,
      input.sha256,
      "Destination verification failed",
    );
    if (phase === "fresh") preflight(targetRecord, "fresh");
    return {
      source: {
        home: source.home.path,
        sha256: input.sha256,
        mtime: input.mtime,
      },
      target: {
        home: target.home.path,
        sha256: output.sha256,
        mtime: output.mtime,
      },
    };
  } finally {
    rmSync(temporary, { force: true });
  }
}

if (executedAsScript(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  try {
    if (command === "create" && args.length === 2) createHome(args[0], args[1]);
    else if (command === "check" && args.length === 2)
      preflight(args[0], args[1]);
    else if (command === "copy" && args.length === 4)
      console.log(JSON.stringify(handoff(args[0], args[1], args[2], args[3])));
    else
      throw new Error(
        "Use create <home> <record>, check <record> fresh|live|resume, or copy <source-record> <target-record> fresh|resume --inactive",
      );
  } catch (error) {
    // Never print cache contents, including when a library assertion fails.
    console.error(error.message);
    process.exitCode = 1;
  }
}
