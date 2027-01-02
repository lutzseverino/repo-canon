import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkSkillDependencies,
  skillProblems,
} from "../scripts/skill-dependencies.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

// A disposable fixture skill from a map of relative paths to contents.
function fixtureSkill(t, files) {
  const directory = mkdtempSync(
    join(tmpdir(), "repo-canon-skill-dependencies-"),
  );
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), content);
  }
  return directory;
}

const frontmatter = "---\nname: fixture\ndescription: A fixture.\n---\n\n";

test("all shipped skills resolve in every selecting profile", () => {
  assert.deepEqual(checkSkillDependencies(root), []);
  const run = spawnSync(
    process.execPath,
    ["scripts/skill-dependencies.mjs", "check"],
    {
      cwd: root,
      encoding: "utf8",
    },
  );
  assert.equal(run.status, 0, run.stderr);
});

function family(t, body, exclude = false) {
  const skill = (name) => ({
    kind: "skill",
    name,
    source: `.agents/skills/${name}`,
  });
  const directory = fixtureSkill(t, {
    "standards.yaml": JSON.stringify({
      defaults: {
        declarations: { main: skill("main"), helper: skill("helper") },
      },
      profiles: {
        full: {},
        small: { declarations: exclude ? { helper: { exclude: true } } : {} },
      },
    }),
    ".agents/skills/main/SKILL.md": frontmatter,
    ".agents/skills/main/references/detail.md": body,
    ".agents/skills/helper/SKILL.md": frontmatter,
    ".agents/skills/helper/guide.md": "# Help",
  });
  return checkSkillDependencies(directory);
}

test("missing named skills fail in references, except separately installed upstream skills", (t) => {
  for (const call of ["Use `absent`", "call `absent`", "the `absent` skill"])
    assert.ok(family(t, call).some((problem) => problem.includes("absent")));
  assert.deepEqual(
    family(
      t,
      "Use `adopt-repository-standards` and the `repository-standards` skill.",
    ),
    [],
  );
});

test("literal examples and links outside the skill tree are not calls", (t) => {
  assert.deepEqual(
    family(
      t,
      "Read [the guide](../../../../CONTRIBUTING.md) with `node`.\n\n```md\nUse `example`.\n```",
    ),
    [],
  );
});

test("slash commands cannot bypass the name check", (t) => {
  for (const call of [
    "Use /helper",
    "Start `/helper`",
    "run `/helper`",
    "the `/helper` skill",
  ])
    assert.ok(family(t, call).some((problem) => problem.includes("helper")));
});

test("a profile cannot exclude a skill another installed skill calls or links", (t) => {
  for (const body of [
    "Call `helper`.",
    "Build several with `helper`.",
    "Pass the result to `helper`.",
    "[Help](../../helper/guide.md#help)",
  ]) {
    assert.deepEqual(family(t, body), []);
    const problems = family(t, body, true);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /small.*main.*helper/);
  }
});

test("a sibling link needs a real file and cannot link the skill entry", (t) => {
  for (const path of ["missing.md", "SKILL.md"])
    assert.ok(
      family(t, `[Help](../../helper/${path})`).some((problem) =>
        problem.includes("helper"),
      ),
    );
});

test("a sibling import must resolve", (t) => {
  const directory = fixtureSkill(t, {
    "main/run.mjs": 'import { run } from "../helper/missing.mjs";',
    "helper/SKILL.md": frontmatter,
  });
  assert.ok(
    skillProblems(join(directory, "main"), "main").some((problem) =>
      problem.includes("missing.mjs"),
    ),
  );
});

test("t3-code works without installing the roles it names", () => {
  const directory = join(root, ".agents/skills/t3-code");
  assert.deepEqual(
    skillProblems(directory, "t3-code", new Set(["t3-code"])),
    [],
  );
});

test("the thread title skill still rejects other hosts and missing skills", (t) => {
  const directory = fixtureSkill(t, {
    "SKILL.md": "In T3 Code call t3_thread_update.\nOpen Codex.\nUse `absent`.",
  });
  assert.deepEqual(skillProblems(directory, "t3-code"), [
    "t3-code/SKILL.md:2: names the host Codex",
    "t3-code/SKILL.md: missing skill absent",
  ]);
});

test("a fixture skill naming T3 Code or another host application fails", (t) => {
  for (const [host, text] of [
    ["T3 Code", "Map these steps to T3 Code's tools."],
    ["t3", "See `t3-code`."],
    ["t3_", "Call t3_thread_update."],
    ["t3_", "Call t3_delegate_task for each launch."],
    ["Claude Code", "Run this in Claude Code."],
    ["Codex", "Use the Codex app's schedule."],
    ["Cursor", "Open the plan in Cursor."],
  ]) {
    const directory = fixtureSkill(t, {
      "SKILL.md": `${frontmatter}${text}\n`,
    });
    assert.deepEqual(
      skillProblems(directory, "fixture"),
      [`fixture/SKILL.md:6: names the host ${host}`],
      host,
    );
  }
  const pagination = fixtureSkill(t, {
    "page.mjs": "const cursor = page.pageInfo.endCursor;\n",
  });
  assert.deepEqual(skillProblems(pagination, "fixture"), []);
});
