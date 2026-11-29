import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import {
  moduleDigestsFile,
  runtimeFiles,
  runtimeContents,
  runtimeDirectory,
  runtimeModuleDigests,
  runtimeModules,
  runtimePath,
} from "../scripts/babysit-runtime.mjs";
import { skillProblems } from "../scripts/owned-skill-reads.mjs";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url);
const skillPath = ".agents/skills/babysit";

function copiedInstallation(t) {
  const directory = mkdtempSync(join(tmpdir(), "babysit-standalone-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  execFileSync("git", ["init", "--quiet", directory], { timeout: 15000 });
  const skill = join(directory, skillPath);
  cpSync(new URL(skillPath, root), skill, { recursive: true });
  return { directory, skill };
}

function copyCanonicalFiles(directory, files) {
  for (const path of files) {
    const destination = join(directory, path);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(new URL(path, root), destination);
  }
}

function runNode(directory, args, env = {}) {
  const result = spawnSync(process.execPath, args, {
    cwd: directory,
    encoding: "utf8",
    timeout: 15000,
    env: { PATH: process.env.PATH, ...env },
  });
  assert.ifError(result.error);
  return result;
}

function assertCommandUsage(directory, skill) {
  for (const command of ["request", "wait", "merge", "branch-update"]) {
    const result = runNode(directory, [join(skill, `${command}.mjs`)]);
    assert.equal(result.status, 1, `${command}: ${result.stderr}`);
    assert.match(result.stderr, /usage:/i, `${command}: ${result.stderr}`);
    assert.doesNotMatch(result.stderr, /ERR_MODULE_NOT_FOUND/);
  }
}

test("a standalone babysit copy starts every command without adoption or npm", (t) => {
  const { directory, skill } = copiedInstallation(t);
  assertCommandUsage(directory, skill);
});

test("a standalone babysit copy starts every command beside a partial adoption", (t) => {
  const { directory, skill } = copiedInstallation(t);
  copyCanonicalFiles(directory, ["vendor/postern/postern.mjs"]);
  assertCommandUsage(directory, skill);
});

function runWithShippedAdapter(directory, skill, command, args, state) {
  const script = pathToFileURL(join(skill, `${command}.mjs`));
  const bundle = new URL("runtime/vendor/postern/postern.mjs", script);
  const fixture = new URL("./fixtures/postern-babysit.mjs", import.meta.url);
  return runNode(
    directory,
    [
      "--input-type=module",
      "-e",
      `import { main } from ${JSON.stringify(script.href)};
       import { connect } from ${JSON.stringify(bundle.href)};
       import { fixtureConnection } from ${JSON.stringify(fixture.href)};
       const code = await main(process.argv.slice(1), fixtureConnection(connect));
       if (typeof code === "number") process.exitCode = code;`,
      "--",
      ...args,
    ],
    { FAKE_GH_STATE: state },
  );
}

test("an older canonical set retains the runner owner handoff through the shipped adapter", (t) => {
  const { directory, skill } = copiedInstallation(t);
  copyCanonicalFiles(directory, runtimeModules);
  const validator = join(
    directory,
    "vendor/repo-canon/validate-issue-contract.mjs",
  );
  // Model a complete older adoption whose validator lacks the runner helper export.
  const currentValidator = readFileSync(validator, "utf8");
  assert.match(
    currentValidator,
    /export async function readTrustedResultAccount/,
  );
  writeFileSync(
    validator,
    currentValidator.replace(
      "export async function readTrustedResultAccount",
      "async function readTrustedResultAccount",
    ),
  );
  const head = "a".repeat(40);
  const state = join(directory, "state.json");
  writeFileSync(
    state,
    JSON.stringify({
      head,
      requiredChecks: { version: 1, checks: ["PR metadata", "Runner checks"] },
    }),
  );

  const wait = runWithShippedAdapter(directory, skill, "wait", ["12"], state);
  const merge = runWithShippedAdapter(
    directory,
    skill,
    "merge",
    ["12", head],
    state,
  );
  assert.equal(wait.status, 7, wait.stderr);
  assert.equal(merge.status, 3, merge.stderr);
  for (const result of [wait, merge]) {
    assert.match(result.stderr, /Owner handoff required/);
    assert.match(result.stderr, /REPO_CANON_RUNNER_ACCOUNT is unset/);
  }
  assert.equal(JSON.parse(readFileSync(state, "utf8")).merge, undefined);
});

function assertPlatformErrorIdentity(directory, skill, bundle) {
  const platform = pathToFileURL(join(skill, "platform.mjs"));
  const result = runNode(directory, [
    "--input-type=module",
    "-e",
    `import assert from "node:assert/strict";
     import { connectionFor } from ${JSON.stringify(platform.href)};
     import { PlatformError } from ${JSON.stringify(pathToFileURL(bundle).href)};
     assert.throws(() => connectionFor("invalid repository selector"), PlatformError);`,
  ]);
  assert.equal(result.status, 0, result.stderr);
}

test("the copied skill shares Postern with a complete same-release adoption", (t) => {
  const { directory, skill } = copiedInstallation(t);
  copyCanonicalFiles(directory, runtimeModules);
  assertPlatformErrorIdentity(
    directory,
    skill,
    join(directory, "vendor/postern/postern.mjs"),
  );
});

test("a changed canonical dependency outside vendor selects the shipped Postern copy", (t) => {
  const { directory, skill } = copiedInstallation(t);
  copyCanonicalFiles(directory, runtimeModules);
  const changedModule = join(directory, "operations/lib/canonical-labels.mjs");
  writeFileSync(
    changedModule,
    `${readFileSync(changedModule, "utf8")}\n// Different revision.\n`,
  );
  assertPlatformErrorIdentity(
    directory,
    skill,
    join(skill, "runtime/vendor/postern/postern.mjs"),
  );
});

test("shipped runtime matches every canonical owner and retains all license notices", () => {
  const directory = new URL(`${runtimeDirectory}/`, root);
  const files = readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      join(entry.parentPath, entry.name).slice(fileURLToPath(directory).length),
    )
    .sort();
  assert.deepEqual(
    files,
    [...runtimeFiles.map(runtimePath), moduleDigestsFile].sort(),
  );
  assert.equal(
    readFileSync(new URL(moduleDigestsFile, directory), "utf8"),
    runtimeModuleDigests(fileURLToPath(root)),
  );
  assert.ok(
    !files.some((path) => path.endsWith("package.json")),
    "runtime must not introduce a discoverable Project manifest",
  );
  for (const path of runtimeFiles) {
    assert.equal(
      readFileSync(new URL(runtimePath(path), directory), "utf8"),
      runtimeContents(fileURLToPath(root), path),
      path,
    );
  }
});

test("an edited runtime copy still undergoes standalone path checking", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "babysit-runtime-scan-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  cpSync(new URL(".agents/skills/babysit/", root), directory, {
    recursive: true,
  });
  const path = join(directory, "runtime/vendor/postern/postern.mjs");
  writeFileSync(
    path,
    readFileSync(path, "utf8") + "\n// Read secret/location.json\n",
  );
  assert.ok(
    skillProblems(directory, "babysit").some((problem) =>
      problem.includes("secret/location.json"),
    ),
  );
});

test("standalone request and wait retain trusted checks through the shipped adapter", (t) => {
  const { directory, skill } = copiedInstallation(t);
  const state = join(directory, "state.json");
  writeFileSync(
    state,
    JSON.stringify({
      head: "a".repeat(40),
      author: "owner",
      body: "",
      createdAt: "2026-10-11T05:00:00Z",
      pushedAt: "2026-10-11T05:00:00Z",
      reviewConfiguration: { policy: null, reviewer: null },
      checks: [
        {
          __typename: "StatusContext",
          context: "CI",
          state: "SUCCESS",
          targetUrl: "https://ci/1",
        },
      ],
    }),
  );
  for (const command of ["request", "wait"]) {
    const args =
      command === "wait"
        ? ["12", "--limit", "1", "--interval", "0.01"]
        : ["12"];
    const result = runWithShippedAdapter(
      directory,
      skill,
      command,
      args,
      state,
    );
    assert.equal(result.status, 0, result.stderr);
  }
});
