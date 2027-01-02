import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { declarations } from "../scripts/standards-declarations.mjs";
import { execFixtureGit } from "../scripts/support/fixture-git.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const { profiles } = JSON.parse(
  fs.readFileSync(join(root, "standards.json"), "utf8"),
);
const entries = (profile) =>
  profiles[profile].files.map((entry) => {
    const [from, to = from] = entry.split(" -> ");
    return { from, to };
  });

// Installs a profile the way Repo Standards does, folders and links included.
function install(t, profile) {
  const project = fs.realpathSync(
    fs.mkdtempSync(join(tmpdir(), "canon-standards-json-")),
  );
  t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  for (const { from, to } of entries(profile)) {
    fs.mkdirSync(join(project, dirname(to)), { recursive: true });
    fs.cpSync(join(root, from), join(project, to), {
      recursive: true,
      verbatimSymlinks: true,
    });
  }
  fs.writeFileSync(
    join(project, ".repo-standards.json"),
    JSON.stringify({ files: { "AGENTS.md": "", "CONTRIBUTING.md": "" } }),
  );
  execFixtureGit(["init", "-q"], { cwd: project });
  return project;
}

test("standards.json installs what standards.yaml does, apart from these", () => {
  const added = {
    standard: [
      ".agents/skills/.gitattributes",
      ...fs
        .readdirSync(join(root, "rules"))
        .filter((name) => name !== "git-attributes.md")
        .map((name) => `.agents/skills/repository-standards/${name}`),
      "operations/.gitattributes",
      "operations/check-documentation.mjs",
      "operations/lib/documentation-model.mjs",
      "operations/lib/entry-document.mjs",
      "operations/lib/github-operation.mjs",
      "operations/lib/local-markdown-links.mjs",
      "operations/repo-canon.mjs",
      "operations/setup-github-labels.mjs",
      "operations/setup-github-pr-integration.mjs",
      "scripts/.gitattributes",
      "vendor/marked/package.json",
      "vendor/parse5/package.json",
      "vendor/repo-canon/LICENSE",
    ],
    workbench: [
      "vendor/marked/package.json",
      "vendor/parse5/package.json",
      "vendor/repo-canon/LICENSE",
    ],
  };
  // It runs the older Repo Standards.
  const removed = [".github/workflows/standards-update.yml"];
  assert.deepEqual(Object.keys(profiles), ["standard", "workbench"]);
  for (const [name, list] of Object.entries(declarations(root))) {
    if (!profiles[name]) continue;
    const expected = list
      .flatMap((one) =>
        one.kind === "skill"
          ? [`${one.source} -> .agents/skills/${one.name}`]
          : one.exact
            ? [`${one.exact} -> ${one.target}`]
            : [],
      )
      .filter((entry) => !removed.some((path) => entry.endsWith(path)));
    const links = entries(name).filter(({ to }) => to.startsWith(".claude/"));
    const files = entries(name).filter(
      ({ to }) => !links.some((l) => l.to === to),
    );
    assert.deepEqual(
      files
        .filter(({ to }) => !added[name].includes(to))
        .map(({ from, to }) => `${from} -> ${to}`)
        .sort(),
      expected.sort(),
    );
    for (const path of added[name])
      assert.ok(
        files.some(({ to }) => to === path),
        path,
      );
    assert.deepEqual(
      links.map(({ to }) => to.replace(".claude", ".agents")).sort(),
      files
        .map(({ to }) => to.match(/^\.agents\/skills\/[a-z][^/]*/)?.[0])
        .filter((to, index, all) => to && all.indexOf(to) === index)
        .sort(),
      "every skill has its Claude link",
    );
  }
});

test("Claude and Codex can discover t3-code in each installed profile", (t) => {
  for (const profile of Object.keys(profiles)) {
    const project = install(t, profile);
    const skill = join(project, ".agents/skills/t3-code");
    const claude = join(project, ".claude/skills/t3-code");
    assert.equal(fs.realpathSync(claude), skill);
    const entry = fs.readFileSync(join(claude, "SKILL.md"), "utf8");
    const metadata = parse(entry.split("---")[1]);
    assert.equal(metadata.name, "t3-code");
    assert.ok(metadata.description.trim());
    assert.equal(metadata["disable-model-invocation"], false);
    const config = parse(
      fs.readFileSync(join(skill, "agents/openai.yaml"), "utf8"),
    );
    assert.equal(config.policy.allow_implicit_invocation, true);
  }
});

test("Repo Canon checks its own source without an installation", () => {
  // Switching branches can leave the old runtime's ignored node_modules behind.
  assert.equal(
    execFixtureGit(["ls-files", "--", ".repo-standards"], { cwd: root }),
    "",
  );
  for (const path of [
    ".repo-standards.json",
    ".github/workflows/standards-update.yml",
    ".github/workflows/sandbox-image.yml",
  ])
    assert.ok(!fs.existsSync(join(root, path)), path);
  assert.equal(
    fs.realpathSync(join(root, ".agents/skills/repository-standards")),
    fs.realpathSync(join(root, "rules")),
  );
  const check = spawnSync(
    process.execPath,
    ["operations/repo-canon.mjs", "check"],
    {
      cwd: root,
      encoding: "utf8",
    },
  );
  assert.equal(check.status, 0, check.stdout + check.stderr);
});

test("an installed repository can run the check and the setup", (t) => {
  const project = install(t, "standard");
  // npm init writes this one. The installed modules must still load.
  fs.writeFileSync(join(project, "package.json"), '{ "type": "commonjs" }');
  const run = (...args) =>
    spawnSync(process.execPath, ["operations/repo-canon.mjs", ...args], {
      cwd: project,
      encoding: "utf8",
    });
  assert.match(run("check").stdout, /Create docs\/development\/README\.md/);

  fs.mkdirSync(join(project, "docs/development"));
  const write = (path, text) => fs.writeFileSync(join(project, path), text);
  write(
    "docs/README.md",
    "# Documentation\n\nThis maps the documentation.\n\n- [Development](development/README.md): working on it.\n- [Agents](agents/README.md): agent configuration.\n",
  );
  write(
    "docs/development/README.md",
    "# Development\n\nThis explains the setup.\n\n## Setup and validation\n\nRun `npm test`.\n",
  );
  const good = run("check");
  assert.equal(good.status, 0, good.stdout + good.stderr);

  fs.mkdirSync(join(project, "apps/web/docs/adr"), { recursive: true });
  write("apps/web/docs/README.md", "# Web\n\n[Gone](gone.md)\n");
  assert.equal(run("check").status, 0, "not a documentation tree yet");
  write("apps/web/docs/adr/README.md", "# Decisions\n\nWhat we chose.\n");
  assert.match(
    run("check").stdout,
    /apps\/web\/docs\/README\.md links to missing gone\.md/,
  );

  write("README.md", "# Project\n\n[Guide](docs/gone.md)\n");
  const broken = run("check");
  assert.equal(broken.status, 1);
  assert.match(broken.stdout, /README\.md links to missing docs\/gone\.md/);

  // Without a GitHub remote both scripts load, explain that and change nothing.
  const setup = run("setup");
  assert.equal(setup.status, 1);
  assert.equal(setup.stderr, "");
  assert.match(setup.stdout, /\n.*\nAdd \.github\/required-checks\.json/);
  fs.unlinkSync(join(project, ".repo-standards.json"));
  assert.equal(run("setup").stdout, setup.stdout);
  assert.equal(run("other").status, 1);
});

test("a workbench inside a CommonJS project can run its skills' commands", (t) => {
  const project = install(t, "workbench");
  fs.writeFileSync(join(project, "package.json"), '{ "type": "commonjs" }');
  for (const command of [
    ".agents/skills/babysit/round.mjs",
    ".agents/skills/triage/ready.mjs",
  ]) {
    const { stderr } = spawnSync(process.execPath, [command], {
      cwd: project,
      encoding: "utf8",
    });
    assert.match(stderr, /usage/i, command);
  }
});

test("GitHub's language statistics skip the installed code", (t) => {
  const project = install(t, "standard");
  const code = fs
    .readdirSync(project, { recursive: true, encoding: "utf8" })
    .filter(
      (path) =>
        /\.(mjs|js|sh)$/.test(path) && !/^(\.git|vendor|\.claude)/.test(path),
    );
  assert.ok(code.length > 20);
  const marked = execFixtureGit(
    ["check-attr", "linguist-vendored", "--", ...code, "scripts/own.mjs"],
    { cwd: project, encoding: "utf8" },
  );
  assert.deepEqual(marked.match(/.*: unspecified/g), [
    "scripts/own.mjs: linguist-vendored: unspecified",
  ]);
});

test("the skill names every rule it installs", () => {
  const skill = fs.readFileSync(join(root, "rules/SKILL.md"), "utf8");
  for (const name of fs.readdirSync(join(root, "rules")))
    if (!["SKILL.md", "git-attributes.md"].includes(name))
      assert.ok(skill.includes(`(${name})`), name);
});
