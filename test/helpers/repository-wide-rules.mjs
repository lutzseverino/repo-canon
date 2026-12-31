import { scratchRoot } from "./temporary-directory.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { declarations } from "../../scripts/standards-declarations.mjs";
import { interpretMarkdown } from "../../operations/lib/rendered-markdown.mjs";
import {
  ownedSetupFiles,
  ownedSkills,
  snapshotPath,
} from "../../scripts/upstream-bases.mjs";
import {
  assessments,
  files,
  scopes,
} from "../../scripts/release/adoption-fixture.mjs";
import { fixtureSource, publicCli, sourceUrl } from "./fixture-source.mjs";
import { runtimeModules } from "../../scripts/babysit-runtime.mjs";
import {
  assertRuntimeUsage,
  runtimeCheckouts,
  runtimeCommands,
} from "./runtime-checkout.mjs";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const version = "v1.0.0";
const previousVersion = "v0.18.0";
const orchestrateVersion = "v0.99.0";
const sourceVersion = "v0.19.0";
// The last release whose worked block omits the code-review skill and the
// factory label metadata.
const latestRelease = "v0.27.0";
// Declarations with an empty confirmed scope, and the profiles that select
// them. Only earlier releases declare `comments` and `planning`.
const emptyScope = {
  comments: ["standard", "factory"],
  planning: ["standard", "factory"],
  "github-repository-configuration": ["standard", "factory"],
  "factory-workflow": ["factory"],
};
// Each declared path and the declaration whose rules a lookup prints for it.
const fileRules = {
  ".gitattributes": "git-attributes",
  "docs/README.md": "documentation",
  "docs/agents/project.md": "project-agent-guidance",
  LICENSE: "repository-license",
  "README.md": "repository-readme",
  ".scriptorium/Dockerfile": "factory-sandbox-image",
};

// Exercise the published CLI, with its real acquisition, adoption, installation
// and rules lookup. Only GitHub HTTP and Git transport use disposable fixtures.
// No Scriptorium implementation or host is needed.
// A Project that matches the typescript-node stack's manifest facts.
const nodeProject = {
  "package.json": `${JSON.stringify(
    {
      name: "wordtally",
      private: true,
      type: "module",
      packageManager: "pnpm@11.1.2",
      engines: { node: ">=24 <25 || >=26 <27" },
      scripts: { validate: "oxlint && prettier --check . && node --test" },
      devDependencies: { oxlint: "1.86.0", prettier: "3.9.9" },
    },
    null,
    2,
  )}\n`,
  "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
};

function webProject(stack) {
  const base = JSON.parse(nodeProject["package.json"]);
  return {
    ...nodeProject,
    "package.json": JSON.stringify({
      ...base,
      description:
        stack === "astro"
          ? "A static content site"
          : "A client-side app owning routing and state",
      dependencies:
        stack === "astro"
          ? { astro: "7.0.0", react: "19.0.0" }
          : { vite: "8.0.0", react: "19.0.0" },
      devDependencies: {
        ...base.devDependencies,
        shadcn: "4.1.0",
        "prettier-plugin-astro": "0.14.0",
      },
      scripts: {
        validate: "pnpm run ui:check",
        "ui:add": "shadcn add",
        "ui:update": "shadcn add --overwrite",
        "ui:check": "node integrity.mjs",
      },
    }),
    [`${stack}.config.mjs`]: "export default {};\n",
    "components.json": JSON.stringify({
      style: "base-nova",
      iconLibrary: "lucide",
    }),
  };
}

// The assessment of the stack for the adoption with one conforming Project.
const stackAssessment = {
  status: "satisfied",
  explanation:
    "package.json is Wordtally's only Project, and it meets the typescript-node stack rules.",
  evidence: [
    "package.json sets pnpm 11, Node.js 24 or 26, oxlint 1, Prettier 3 and a validate script running node --test.",
  ],
  scopeValidity: Object.fromEntries(
    ["afterFixes", "current"].map((review) => [
      review,
      {
        status: "valid",
        explanation: "package.json is the repository's only manifest.",
        evidence: ["No other package.json or workspace configuration exists."],
        additionalPaths: [],
      },
    ]),
  ),
};

// The installed files a profile selects that Linguist would count: each exact
// file's target and every file of each installed skill directory, outside the
// paths Linguist's default vendor list or Repository Standards already cover.
export function countedFiles(profile) {
  const paths = [];
  for (const declaration of declarations(root)[profile]) {
    if (declaration.kind === "file" && declaration.exact)
      paths.push(declaration.target);
    if (declaration.kind === "skill")
      for (const entry of readdirSync(join(root, declaration.source), {
        recursive: true,
        withFileTypes: true,
      }))
        if (entry.isFile())
          paths.push(
            join(
              ".agents/skills",
              declaration.name,
              relative(
                join(root, declaration.source),
                join(entry.parentPath, entry.name),
              ),
            ),
          );
  }
  return paths
    .filter((path) => /\.(?:mjs|js|sh)$/.test(path))
    .filter((path) => !/^(?:vendor|\.github|\.repo-standards)\//.test(path))
    .sort();
}

// The guidance's worked block, as an adopter copies it into `.gitattributes`.
export function workedBlock(guidance) {
  const block = /```gitattributes\n([\s\S]*?)\n\s*```/.exec(guidance);
  assert.ok(block, "the guidance gives a worked attributes block");
  return block[1].replaceAll(/^ {3}/gm, "") + "\n";
}

const cli = publicCli(scratchRoot);
export const validation = JSON.parse(
  execFileSync(cli, ["source", "validate", root, "--json"], {
    encoding: "utf8",
  }),
);

// The adoptions each suite runs. A suite is a file of its own,
// `test/repository-wide-<suite>.test.mjs`, so the test runner can run them at
// once, and each holds about the same work.
export const suites = {
  fresh: ["standard", "factory", "node", "factory-policy"],
  "fresh-web": [
    "astro-standard",
    "astro-factory",
    "vite-standard",
    "vite-factory",
  ],
  "astro-updates": ["astro-standard-update", "astro-factory-update"],
  "vite-updates": ["vite-standard-update", "vite-factory-update"],
  "legacy-updates": ["factory-update"],
  // The control: a fresh adoption and an update with every read from Git itself.
  "plain-git": ["standard-update"],
  "release-updates": ["standard-release-update", "factory-release-update"],
  "orchestrate-updates": [
    "edited-update",
    "standard-orchestrate-update",
    "factory-orchestrate-update",
  ],
  "source-updates": ["source-update"],
  "migration-updates": ["factory-both-update", "source-unknown-update"],
};

export const adoptions = /** @type {[string, string, object][]} */ ([
  ["standard", "standard", {}],
  ["factory", "factory", {}],
  ["source-update", "factory", {}],
  ["factory-both-update", "factory", {}],
  ["source-unknown-update", "factory", {}],
  ["edited-update", "standard", {}],
  ["standard-orchestrate-update", "standard", {}],
  ["factory-orchestrate-update", "factory", {}],
  ["node", "standard", nodeProject],
  ...["astro", "vite"].flatMap((stack) =>
    ["standard", "factory"].flatMap((profile) => [
      [`${stack}-${profile}`, profile, webProject(stack)],
      [`${stack}-${profile}-update`, profile, webProject(stack)],
    ]),
  ),
  ["standard-update", "standard", {}],
  ["standard-release-update", "standard", {}],
  ["factory-release-update", "factory", {}],
  [
    "factory-policy",
    "factory",
    {
      ".github/factory-model-policy.json": "repository-owned policy bytes\r\n",
      ".github/factory-label-roles.json":
        '{ "version": 1, "repositoryHold": "ops:hold", "modelLabelPrefix": false }\r\n',
    },
  ],
  [
    "factory-update",
    "factory",
    {
      ".github/factory-model-policy.json":
        '{ "repository-owned": "opaque to Repo Canon" }\n',
    },
  ],
]);

/** @param {string} suite */
export function testAdoptions(suite) {
  for (const label of suites[suite]) {
    const [, profile, extraFiles] = adoptions.find(([name]) => name === label);
    testAdoption(label, profile, extraFiles);
  }
}

function testAdoption(label, profile, extraFiles) {
  test(`public CLI 13.0.0 adopts and updates with repository-wide and stack rules: ${label}`, (t) => {
    const directory = mkdtempSync(join(tmpdir(), "repo-canon-workflow-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const { source, env, git, publish } = fixtureSource(directory, validation, {
      plainGit: suites["plain-git"].includes(label),
    });
    // The local baseline differs only in the installed skill, so the CLI
    // can reuse its Git attributes assessment during the update.
    const entry = join(source, ".agents/skills/orchestrate/SKILL.md");
    const candidate = readFileSync(entry);
    const tagRevision = (content, message, tag) => {
      writeFileSync(entry, content);
      git(
        source,
        "-c",
        "commit.gpgsign=false",
        "commit",
        "--quiet",
        "-am",
        message,
      );
      git(source, "-c", "tag.gpgsign=false", "tag", tag);
    };
    tagRevision(
      Buffer.concat([candidate, Buffer.from("\nFixture baseline.\n")]),
      "Baseline",
      orchestrateVersion,
    );
    tagRevision(candidate, "Candidate", version);
    const web = label.startsWith("astro-")
      ? "astro"
      : label.startsWith("vite-")
        ? "vite"
        : null;
    const node = label === "node";
    const selectedStack = web ?? (node ? "node" : null);
    const authoring = label.startsWith("source-");
    const edited = label === "edited-update";
    const baselineVersion = authoring
      ? sourceVersion
      : edited || label.includes("-orchestrate-")
        ? orchestrateVersion
        : label.includes("-release-")
          ? latestRelease
          : previousVersion;
    // Fetch the actual release the case updates from, even in a shallow CI
    // checkout, then serve its objects alongside the candidate.
    const released =
      label.endsWith("-update") && baselineVersion !== orchestrateVersion
        ? [baselineVersion]
        : [];
    for (const tag of released)
      git(
        source,
        "fetch",
        "--quiet",
        "https://github.com/lutzseverino/repo-canon",
        `refs/tags/${tag}:refs/tags/${tag}`,
      );
    publish([version, orchestrateVersion, ...released]);
    const project = join(directory, label);
    mkdirSync(project);
    for (const [path, content] of Object.entries({ ...files, ...extraFiles })) {
      mkdirSync(dirname(join(project, path)), { recursive: true });
      const target = label.endsWith("-update")
        ? join(project, path.replace(".scriptorium/", ".factory/"))
        : join(project, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
    const originalAttributes =
      label === "standard"
        ? "# Project-owned attributes\n"
        : "* text=auto eol=lf\n*.bat text eol=crlf\n# Project-owned attributes\n";
    writeFileSync(join(project, ".gitattributes"), originalAttributes);
    const ownScripts = [
      "scripts/own.mjs",
      "operations/own.mjs",
      ".agents/skills/own/scripts/run.sh",
    ];
    for (const path of ownScripts) {
      mkdirSync(dirname(join(project, path)), { recursive: true });
      writeFileSync(join(project, path), "# Repository-owned source\n");
    }
    git(project, "init", "--quiet");
    git(project, "add", "--all");
    git(
      project,
      "-c",
      "commit.gpgsign=false",
      "commit",
      "--quiet",
      "-m",
      "Fixture project",
    );
    const invoke = (...args) => {
      const child = spawnSync(cli, [...args, "--project", project, "--json"], {
        cwd: project,
        env,
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
      });
      assert.ifError(child.error);
      const report = JSON.parse(child.stdout || child.stderr);
      return { report, child };
    };
    const adopt = (selectedVersion) => {
      let { report } = invoke(
        "adopt",
        sourceUrl,
        "--standards-version",
        selectedVersion,
        "--profile",
        profile,
      );
      let attributesRequested = false;
      for (
        let round = 0;
        report.outcome !== "complete" && round < 10;
        round++
      ) {
        assert.ok(
          ["answers-required", "contextual"].includes(report.outcome),
          JSON.stringify(report),
        );
        for (const entry of report.contextual ?? []) {
          if (emptyScope[entry.id]) {
            assert.ok(emptyScope[entry.id].includes(profile), entry.id);
            assert.deepEqual(entry.allowedTargets, {
              paths: [],
              directories: [],
            });
          }
          if (entry.id === "git-attributes") {
            assert.deepEqual(entry.allowedTargets, {
              paths: [".gitattributes"],
              directories: [],
            });
          }
        }
        if (
          [version, orchestrateVersion].includes(selectedVersion) &&
          report.missing.includes("assessment:factory-sandbox-image")
        ) {
          const entry = report.contextual.find(
            ({ id }) => id === "factory-sandbox-image",
          );
          assert.deepEqual(entry.allowedTargets, {
            paths: [
              ".scriptorium/Dockerfile",
              ".factory/Dockerfile",
              ".factory/config.json",
            ],
            directories: [],
          });
          // Execute the contextual instructions inside the active public-CLI run.
          // Exact config installation/retirement and all state remain CLI-owned.
          const canonical = join(project, ".scriptorium/Dockerfile");
          const legacy = join(project, ".factory/Dockerfile");
          mkdirSync(dirname(canonical), { recursive: true });
          if (!existsSync(canonical) && existsSync(legacy))
            renameSync(legacy, canonical);
          if (!existsSync(canonical))
            writeFileSync(canonical, "FROM node:24-bookworm\n");
          rmSync(legacy, { force: true });
          rmSync(join(project, ".factory/config.json"), { force: true });
          const oldDirectory = join(project, ".factory");
          if (
            existsSync(oldDirectory) &&
            readdirSync(oldDirectory).length === 0
          )
            rmSync(oldDirectory, { recursive: true });
        }
        // The contextual inventory includes reused assessments. Only an actual
        // missing question authorizes new contextual work and a new judgment.
        if (report.missing.includes("assessment:git-attributes")) {
          attributesRequested = true;
          const guidance =
            selectedVersion !== version
              ? git(
                  source,
                  "show",
                  `${selectedVersion}:guidance/git-attributes.md`,
                )
              : readFileSync(join(root, "guidance/git-attributes.md"), "utf8");
          const block = /```gitattributes\n([\s\S]*?)\n\s*```/.exec(guidance);
          assert.ok(block, "the guidance gives a worked attributes block");
          writeFileSync(
            join(project, ".gitattributes"),
            originalAttributes + block[1].replaceAll(/^ {3}/gm, "") + "\n",
          );
        }
        const questions = report.answers.questions.map((question) => {
          const [kind, name] = question.id.split(":");
          let answer = question.answer;
          if (kind === "scope") {
            // Updates offer the previous confirmed answer alongside a fresh
            // discovery draft. Reassess stack membership with that draft;
            // an old Node inclusion must not override new web exclusions.
            if (/^typescript-(?:node|astro|vite)-stack$/.test(name))
              answer = question.details?.draft ?? answer;
            answer ??= scopes[name];
          }
          if (kind === "assessment" && report.missing.includes(question.id))
            answer =
              name === `typescript-${selectedStack}-stack` ||
              (web &&
                selectedVersion === previousVersion &&
                name === "typescript-node-stack")
                ? {
                    ...stackAssessment,
                    explanation: `The fixture root matches ${name}; its retained configuration and manifest provide the evidence.`,
                    evidence: [
                      "package.json, components.json and framework configuration establish membership and tools; the fixture assessment accepts the remaining contextual rules.",
                    ],
                  }
                : assessments[name];
          if (
            kind === "assessment" &&
            report.missing.includes(question.id) &&
            name === "git-attributes" &&
            [previousVersion, latestRelease].includes(selectedVersion)
          )
            answer = {
              ...assessments[name],
              evidence: [
                "The previous release's worked block covers its counted installed files while preserving every repository-owned attribute line.",
              ],
            };
          if (
            kind === "scope" &&
            /^typescript-(?:node|astro|vite)-stack$/.test(name) &&
            selectedVersion === version
          ) {
            // The stack's discovery script drafts the entry, with no scope
            // unless the repository holds a conforming Project.
            assert.deepEqual(answer.unresolved, []);
            const covered = name === `typescript-${selectedStack}-stack`;
            assert.equal(
              answer.noScope,
              covered ? undefined : true,
              `${label} ${name}: ${JSON.stringify(question)}`,
            );
            assert.deepEqual(
              answer.candidates.map(({ path, decision }) => [path, decision]),
              selectedStack
                ? [["package.json", covered ? "include" : "exclude"]]
                : [],
            );
          }
          if (kind === "version") answer = selectedVersion;
          if (kind === "profile") answer = profile;
          if (kind === "remote-setup") answer = "defer";
          if (kind === "checks") answer ??= "github";
          if (
            kind === "inspection" &&
            report.missing.some((id) => !/^(inspection|remote-setup)$/.test(id))
          )
            answer = null;
          assert.notEqual(answer, undefined, question.id);
          if (emptyScope[name] && kind === "scope") {
            assert.ok(emptyScope[name].includes(profile), name);
            assert.deepEqual(answer.candidates, []);
            assert.deepEqual(answer.unresolved, []);
          }
          if (kind === "confirmation") answer = question.details.identity;
          if (
            selectedVersion === version &&
            label === "source-unknown-update" &&
            kind === "assessment" &&
            name === "factory-sandbox-image"
          )
            answer = {
              status: "blocked",
              explanation:
                "The legacy directory contains an unknown file outside the explicit file targets; preserve it and stop migration completion.",
              evidence: [
                ".factory/extra.txt remains byte for byte; only the two known legacy files were removed.",
              ],
            };
          return { ...question, answer };
        });
        const answers = join(directory, `${label}-answers.json`);
        writeFileSync(
          answers,
          JSON.stringify({ ...report.answers, questions }),
        );
        ({ report } = invoke("adopt", "--answers", answers));
        if (
          selectedVersion === version &&
          label === "source-unknown-update" &&
          report.run?.reason?.startsWith("ASSESSMENT_BLOCKED:")
        ) {
          assert.equal(report.outcome, "contextual");
          assert.equal(report.run.outcome, "incomplete");
          assert.equal(report.run.phase, "assessment");
          const status = invoke("status").report;
          assert.equal(status.readyToCommit, false);
          assert.deepEqual(status.readinessReasons, [
            "An adoption run is active.",
          ]);
          assert.equal(
            readFileSync(join(project, ".factory/extra.txt"), "utf8"),
            "unknown repository content\n",
          );
          return false;
        }
      }
      assert.equal(report.outcome, "complete", JSON.stringify(report));
      const status = invoke("status").report;
      assert.equal(
        status.readyToCommit,
        true,
        `${label}: ${JSON.stringify(status)}`,
      );
      return attributesRequested;
    };
    if (label.endsWith("-update")) {
      assert.equal(
        adopt(baselineVersion),
        true,
        `${label} records the previous release's requested Git attributes assessment`,
      );
      if (baselineVersion === previousVersion)
        assert.equal(
          git(
            project,
            "check-attr",
            "linguist-vendored",
            "--",
            ".agents/skills/triage/ready.mjs",
          ),
          ".agents/skills/triage/ready.mjs: linguist-vendored: unspecified",
          "the conforming previous adoption has no triage executable entry",
        );
      if (baselineVersion === latestRelease)
        for (const name of ["comments", "github-repository-configuration"])
          assert.ok(
            existsSync(join(project, `.repo-standards/rules/${name}.md`)),
            `${label} starts with ${name} rules for the update to remove`,
          );
      if (baselineVersion === latestRelease)
        assert.equal(
          git(
            project,
            "check-attr",
            "linguist-vendored",
            "--",
            ".agents/skills/code-review/ownership-facts.mjs",
          ),
          ".agents/skills/code-review/ownership-facts.mjs: linguist-vendored: unspecified",
          "the conforming latest release adoption has no code-review entry",
        );
      git(project, "add", "--all");
      git(
        project,
        "-c",
        "commit.gpgsign=false",
        "commit",
        "--quiet",
        "-m",
        `Adopt ${baselineVersion}`,
      );
      if (profile === "factory" && baselineVersion !== orchestrateVersion) {
        const distinctive = Buffer.from(
          "FROM node:24-bookworm\r\n# repository-owned old-only toolchain\r\n",
        );
        writeFileSync(join(project, ".factory/Dockerfile"), distinctive);
        if (label === "factory-both-update") {
          mkdirSync(join(project, ".scriptorium"), { recursive: true });
          writeFileSync(
            join(project, ".scriptorium/Dockerfile"),
            "FROM node:26-bookworm\n# canonical content wins\n",
          );
          writeFileSync(
            join(project, ".scriptorium/config.json"),
            '{"version":3,"comments":"replace through normal exact-file confirmation"}\n',
          );
          writeFileSync(
            join(project, ".factory/config.json"),
            '{"version":3,"comments":"edited legacy config must be deleted"}\n',
          );
        }
        if (label === "source-unknown-update")
          writeFileSync(
            join(project, ".factory/extra.txt"),
            "unknown repository content\n",
          );
        git(project, "add", "--all");
        git(
          project,
          "commit",
          "--quiet",
          "-m",
          "Repository-owned toolchain and migration inputs",
        );
      }
      const entryPath = ".agents/skills/orchestrate/SKILL.md";
      assert.equal(
        existsSync(join(project, entryPath)),
        [sourceVersion, orchestrateVersion].includes(baselineVersion),
        `${label} starts from the expected skill selection`,
      );
      if (edited) {
        writeFileSync(join(project, entryPath), "# Local skill edits\n");
        git(project, "add", entryPath);
        git(project, "commit", "--quiet", "-m", "Edit installed skill");
      }
    }
    if (label === "source-unknown-update") {
      adopt(version);
      assert.equal(
        readFileSync(join(project, ".factory/extra.txt"), "utf8"),
        "unknown repository content\n",
      );
      return;
    }
    // The local preceding release has identical contextual rules, so the CLI
    // reuses its assessment; the historical release requires a new one.
    assert.equal(
      adopt(version),
      !label.endsWith("-update") || baselineVersion !== orchestrateVersion,
      `${label} preserves the CLI's contextual assessment reuse`,
    );
    for (const folder of [".agents", ".claude"])
      assert.deepEqual(
        readFileSync(join(project, folder, "skills/orchestrate/SKILL.md")),
        candidate,
        `${label} installs the current orchestrator through ${folder}`,
      );
    if (profile === "factory") {
      assert.equal(
        existsSync(join(project, ".factory")),
        false,
        `${label} deletes legacy inputs within the run`,
      );
      const dockerfile = readFileSync(join(project, ".scriptorium/Dockerfile"));
      if (label.endsWith("-update") && baselineVersion !== orchestrateVersion) {
        assert.deepEqual(
          dockerfile,
          Buffer.from(
            label === "factory-both-update"
              ? "FROM node:26-bookworm\n# canonical content wins\n"
              : "FROM node:24-bookworm\r\n# repository-owned old-only toolchain\r\n",
          ),
        );
        git(project, "add", "--all");
        git(project, "commit", "--quiet", "-m", "Complete canonical migration");
        adopt(version);
        assert.deepEqual(
          readFileSync(join(project, ".scriptorium/Dockerfile")),
          dockerfile,
        );
        assert.equal(existsSync(join(project, ".factory")), false);
      }
    }
    if (profile === "factory")
      assert.deepEqual(
        readFileSync(join(project, ".scriptorium/config.json")),
        readFileSync(join(root, ".scriptorium/config.json")),
        `${label} installs the shipped version-3 factory configuration byte for byte`,
      );
    const modelPolicy = ".github/factory-model-policy.json";
    if (Object.hasOwn(extraFiles, modelPolicy))
      assert.equal(
        readFileSync(join(project, modelPolicy), "utf8"),
        extraFiles[modelPolicy],
        `${label} preserves repository policy bytes`,
      );
    else
      assert.equal(
        existsSync(join(project, modelPolicy)),
        false,
        `${label} never seeds model policy`,
      );
    const checks = invoke("check").report.checks;
    assert.deepEqual(
      checks
        .filter(({ declaration }) => declaration === "factory-workflow")
        .map(({ id, status }) => [id, status]),
      profile === "factory" ? [["factory-label-roles", "passed"]] : [],
      `${label} validates Canon label roles only for the factory profile`,
    );
    const labelRoles = ".github/factory-label-roles.json";
    if (Object.hasOwn(extraFiles, labelRoles))
      assert.equal(
        readFileSync(join(project, labelRoles), "utf8"),
        extraFiles[labelRoles],
      );
    else
      assert.equal(
        existsSync(join(project, labelRoles)),
        false,
        `${label} needs no role declaration`,
      );
    // Exercise no scope and covered checks/rules for all stacks in both profiles,
    // including updates from a source that did not ship web declarations.
    const rules = invoke("rules", "package.json").report.rules;
    for (const stack of ["node", "astro", "vite"]) {
      const declaration = `typescript-${stack}-stack`;
      const covered = stack === selectedStack;
      assert.deepEqual(
        checks
          .filter((check) => check.declaration === declaration)
          .map(({ id, status }) => [id, status]),
        covered ? [[`${declaration}-manifests`, "passed"]] : [],
        label,
      );
      const selectedRules = rules.filter(
        (rule) => rule.declaration === declaration,
      );
      assert.equal(
        selectedRules.length,
        covered ? 1 : 0,
        `${label} ${declaration} rules`,
      );
      if (covered)
        assert.equal(
          selectedRules[0].content,
          readFileSync(
            join(
              root,
              stack === "node"
                ? "rules/typescript-node-stack.md"
                : "rules/typescript-web-stacks.md",
            ),
            "utf8",
          ),
        );
      assert.equal(
        existsSync(join(project, `.repo-standards/rules/${declaration}.md`)),
        covered,
        label,
      );
    }
    assert.ok(
      readFileSync(join(project, ".gitattributes"), "utf8").startsWith(
        originalAttributes,
      ),
      `${profile} preserves every repository-owned attribute line`,
    );
    for (const [paths, expected] of /** @type {[string[], string][]} */ ([
      [countedFiles(profile), "set"],
      [ownScripts, "unspecified"],
    ])) {
      for (const path of paths) assert.ok(readFileSync(join(project, path)));
      assert.deepEqual(
        git(project, "check-attr", "linguist-vendored", "--", ...paths).split(
          "\n",
        ),
        paths.map((path) => `${path}: linguist-vendored: ${expected}`),
        `${profile} attributes for installed and repository-owned source`,
      );
    }
    // Adoption installs the source's triage fork and the contribution guide
    // whose rules it carries out, and the opt-in update caller, byte for byte.
    const update = validation.profiles[profile].declarations.find(
      ({ id }) => id === "standards-update-workflow",
    );
    assert.deepEqual(
      readFileSync(join(project, update.target)),
      readFileSync(join(root, update.exact)),
    );
    for (const path of [
      "CONTRIBUTING.md",
      ".agents/skills/triage/ACCEPT.md",
      ".agents/skills/triage/AGENT-BRIEF.md",
      ".agents/skills/triage/CREDITS.md",
      ".agents/skills/triage/FACTORY.md",
      ".agents/skills/triage/SKILL.md",
      ".agents/skills/triage/agents/openai.yaml",
      ...readdirSync(join(root, ".agents/skills/babysit"), {
        recursive: true,
        withFileTypes: true,
      })
        .filter((entry) => entry.isFile())
        .map((entry) => relative(root, join(entry.parentPath, entry.name))),
    ])
      assert.deepEqual(
        readFileSync(join(project, path)),
        readFileSync(join(root, path)),
        `${profile} installs ${path}`,
      );
    // Resolve every repository-relative link in the adopter, where source-only
    // documents do not exist.
    assert.equal(existsSync(join(project, "rules")), false);
    for (const name of Object.keys(emptyScope))
      assert.equal(
        existsSync(join(project, `.repo-standards/rules/${name}.md`)),
        false,
        `${label} installs no ${name} rules`,
      );
    const relativeLinks = interpretMarkdown(
      readFileSync(join(project, "CONTRIBUTING.md"), "utf8"),
    )
      .content.text()
      .links.filter((target) => !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target));
    assert.ok(relativeLinks.length > 0, `${label} has contribution links`);
    for (const target of relativeLinks) {
      const [path, fragment] = target.split("#");
      const destination = join(project, path || "CONTRIBUTING.md");
      assert.ok(existsSync(destination), `${label} resolves file ${target}`);
      const installedDocument = readFileSync(destination, "utf8");
      if (fragment)
        assert.ok(
          interpretMarkdown(installedDocument).headings.some(
            ({ name }) =>
              name
                .toLowerCase()
                .replace(/[^\p{L}\p{N}_\-\s]/gu, "")
                .replace(/\s/g, "-") === decodeURIComponent(fragment),
          ),
          `${label} resolves section ${target}`,
        );
    }
    // Every selected owned skill installs whole from the owned tree. Apart from the
    // CREDITS.md each gains, a skill identical to its upstream base installs
    // the base's bytes, as it did when it installed from the snapshot, and
    // the setup files install their seeds' bytes.
    for (const { name, source, base } of ownedSkills(root)) {
      const selected = validation.profiles[profile].declarations.some(
        (declaration) =>
          declaration.kind === "skill" && declaration.name === name,
      );
      if (!selected) {
        assert.equal(
          existsSync(join(project, source)),
          false,
          `${profile} excludes ${name}`,
        );
        continue;
      }
      const files = readdirSync(join(root, source), {
        recursive: true,
        withFileTypes: true,
      })
        .filter((entry) => entry.isFile())
        .map((entry) =>
          relative(join(root, source), join(entry.parentPath, entry.name)),
        );
      assert.deepEqual(
        readdirSync(join(project, ".agents/skills", name), {
          recursive: true,
          withFileTypes: true,
        })
          .filter((entry) => entry.isFile())
          .map((entry) =>
            relative(
              join(project, ".agents/skills", name),
              join(entry.parentPath, entry.name),
            ),
          )
          .sort(),
        files.sort(),
        `${profile} installs ${name} whole`,
      );
      const unchanged =
        base &&
        /identical to its upstream base/.test(
          readFileSync(join(root, source, "CREDITS.md"), "utf8"),
        );
      for (const path of files) {
        const installed = readFileSync(
          join(project, ".agents/skills", name, path),
        );
        assert.deepEqual(
          installed,
          readFileSync(join(root, source, path)),
          `${profile} installs ${name}/${path} from the owned tree`,
        );
        if (unchanged && path !== "CREDITS.md")
          assert.deepEqual(
            installed,
            readFileSync(join(root, snapshotPath, base.path, path)),
            `${profile} installs ${name}/${path} unchanged from its base`,
          );
      }
    }
    if (authoring) {
      git(project, "add", "--all");
      git(
        project,
        "-c",
        "commit.gpgsign=false",
        "commit",
        "--quiet",
        "-m",
        "Update installed skills",
      );
      adopt(version);
      assert.ok(
        existsSync(join(project, ".agents/skills/orchestrate/SKILL.md")),
      );
      assert.equal(
        git(project, "diff", "--", ".agents/skills/orchestrate"),
        "",
        "a repeated update preserves the installed skill",
      );
    }
    for (const { path, base, edits } of ownedSetupFiles(root))
      if (edits === null)
        assert.deepEqual(
          readFileSync(join(project, path)),
          readFileSync(join(root, snapshotPath, base.path)),
          `${profile} installs ${path} unchanged from its seed`,
        );
    assert.equal(
      existsSync(join(project, ".github/factory-review-policy.json")),
      false,
      `${profile} never enrolls an adopter in app-author review skipping`,
    );
    for (const [path, declaration] of Object.entries(fileRules)) {
      const { report: lookup, child } = invoke("rules", path);
      assert.equal(child.status, 0, JSON.stringify(lookup));
      const selected =
        declaration !== "factory-sandbox-image" || profile === "factory";
      assert.deepEqual(
        lookup.rules
          .filter((rule) => rule.declaration === declaration)
          .map(({ content }) => content),
        selected
          ? [readFileSync(join(root, `rules/${declaration}.md`), "utf8")]
          : [],
        `${label} rules for ${path}`,
      );
    }
    // With no nested project, the project README rules are the only ones that
    // cover the whole repository, so they are all a lookup without a path or for
    // an uncovered file prints.
    for (const path of [null, "wordtally.mjs", ".scriptorium/config.json"]) {
      const { report: lookup, child } = invoke(
        "rules",
        ...(path ? [path] : []),
      );
      assert.equal(child.status, 0, JSON.stringify(lookup));
      assert.deepEqual(
        lookup.rules.map(({ declaration, coverage }) => [
          declaration,
          coverage,
        ]),
        [["project-readmes", "repository"]],
        `${label} rules for ${path}`,
      );
    }
    const configuration = validation.profiles.factory.declarations.find(
      (declaration) => declaration.id === "factory-configuration",
    );
    assert.equal(configuration.kind, "file");
    assert.equal(configuration.target, ".scriptorium/config.json");
    assert.equal(configuration.exact, ".scriptorium/config.json");
    assert.equal(configuration.rules, undefined);
    if (label === "standard") {
      for (const checkout of runtimeCheckouts(
        directory,
        project,
        runtimeModules,
      )) {
        assertRuntimeUsage(checkout, checkout, runtimeCommands);
      }
    }
  });
}
