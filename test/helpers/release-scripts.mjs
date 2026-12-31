// The stub commands, fixture repositories and published releases that the
// release script suites share.
import "./temporary-directory.mjs";
import {
  execFixtureGit,
  fixtureGitEnvironment,
} from "../../scripts/support/fixture-git.mjs";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// The release scripts run against disposable repositories. The public CLI and
// `gh` are external boundaries, so stubs stand in for them: the CLI stub
// delegates `adopt` and `status` to the fake adoption, and the `gh` stub
// reports the releases it is given.
export const scripts = join(
  resolve(dirname(fileURLToPath(import.meta.url)), "../.."),
  "scripts/release",
);

export const fakeAdopt = pathToFileURL(
  join(
    dirname(fileURLToPath(import.meta.url)),
    "../fixtures/fake-repo-standards-adopt.mjs",
  ),
).href;

export const cliStub = `#!/usr/bin/env node
const command = process.argv[2];
if (command === '--version') {
  console.log(process.env.STUB_CLI_VERSION);
} else if (command === 'adopt' || command === 'status') {
  if (command === 'adopt' && process.env.STUB_CLI_VERSION === '6.0.0' && !process.argv.includes('--answers') && !process.argv.includes('--standards-version')) {
    console.log(JSON.stringify({ errors: [{ message: 'The newest release requires a newer CLI; select the previous version explicitly.' }] }));
    process.exit(1);
  }
  import(${JSON.stringify(fakeAdopt)});
} else {
  process.exit(2);
}
`;

export const ghStub = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === 'api') {
  console.log(process.env.STUB_RELEASES || '[]');
} else {
  process.exit(2);
}
`;

export const npmStub = `#!/usr/bin/env node
const { mkdirSync, writeFileSync, chmodSync } = require('node:fs');
const { join } = require('node:path');
const args = process.argv.slice(2);
if (args[0] === 'view') {
  console.log(JSON.stringify(process.env.STUB_NEWEST_CLI || '10.0.0'));
} else if (args[0] === 'install') {
  const version = args.at(-1).split('@').at(-1);
  const path = join(args[args.indexOf('--prefix') + 1], 'node_modules/.bin/repo-standards');
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, '#!/usr/bin/env node\\nprocess.env.STUB_CLI_VERSION = ' + JSON.stringify(version) + ';\\n' + ${JSON.stringify(cliStub.replace(/^#![^\n]*\n/, ""))});
  chmodSync(path, 0o755);
} else process.exit(2);
`;

// Fixture repositories ignore the maintainer's Git configuration, such as tag
// signing, so that they build the same everywhere.
export const identity = {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Fixture",
  GIT_AUTHOR_EMAIL: "fixture@example.com",
  GIT_COMMITTER_NAME: "Fixture",
  GIT_COMMITTER_EMAIL: "fixture@example.com",
};

export function executable(path, content) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content);
  chmodSync(path, 0o755);
}

export function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), "repo-canon-release-scripts-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const repository = join(base, "repository");
  const bin = join(base, "bin");
  executable(join(bin, "gh"), ghStub);
  executable(join(bin, "npm"), npmStub);
  mkdirSync(repository);
  const git = (...args) =>
    execFixtureGit(args, {
      cwd: repository,
      encoding: "utf8",
      env: { ...fixtureGitEnvironment(), ...identity },
    }).trim();
  git("init", "--quiet", "--initial-branch=main");

  const commit = (files, message) => {
    for (const [path, content] of Object.entries(files)) {
      const absolute = join(repository, path);
      if (content === null) {
        rmSync(absolute);
        continue;
      }
      mkdirSync(dirname(absolute), { recursive: true });
      writeFileSync(
        absolute,
        typeof content === "string" ? content : JSON.stringify(content),
      );
    }
    git("add", "--all");
    git("commit", "--quiet", "--allow-empty", "--message", message);
    return git("rev-parse", "HEAD");
  };

  const run = (script, args, environment = {}) => {
    const child = spawnSync(
      process.execPath,
      [join(scripts, script), ...args],
      {
        cwd: repository,
        encoding: "utf8",
        env: {
          ...fixtureGitEnvironment(),
          PATH: `${bin}:${process.env.PATH}`,
          ...environment,
        },
      },
    );
    return { status: child.status, output: `${child.stdout}${child.stderr}` };
  };

  return { path: repository, git, commit, run };
}

export function releaseManifest(cliVersion, profiles, evaluation = false) {
  const actions = [
    "canonical-labels",
    "pull-request-integration",
    ...(evaluation ? ["issue-contract-evaluation"] : []),
  ];
  return (
    `format: repo-standards/v2\nrequires:\n  repo-standards: ">=${cliVersion}"\n` +
    "defaults:\n  declarations:\n    github-repository-configuration:\n      fixes:\n" +
    actions
      .map((id) => `        - id: ${id}\n          remote-setup: {}\n`)
      .join("") +
    "profiles:\n" +
    profiles
      .map((profile) =>
        profile === "workbench"
          ? "  workbench:\n    declarations:\n      github-repository-configuration: { exclude: true }\n"
          : `  ${profile}:\n    declarations: {}\n`,
      )
      .join("")
  );
}

export const releaseProfiles = ["standard", "factory", "workbench"];

export const evaluationRelease = {
  documents: {
    "standards.yaml": releaseManifest("7.0.0", releaseProfiles, true),
  },
};

// v1.0.0 as the workflow finds it: tagged, without a GitHub release.
// `documents` replaces files of its commit, and the previous release v0.9.0
// declares `previousProfiles`.
export function taggedRelease(
  t,
  documents = {},
  previousProfiles = ["standard", "factory"],
  previousFloor = "6.0.0",
  previousManifest = undefined,
) {
  const repository = fixture(t);
  const previousCommit = repository.commit(
    {
      "standards.yaml":
        previousManifest ?? releaseManifest(previousFloor, previousProfiles),
    },
    "previous",
  );
  repository.git("tag", "--annotate", "v0.9.0", "--message", "previous");
  const releaseCommit = repository.commit(
    {
      "standards.yaml": releaseManifest("7.0.0", releaseProfiles),
      ...documents,
    },
    "release",
  );
  repository.git(
    "tag",
    "--annotate",
    "v1.0.0",
    "--message",
    "Repo Canon v1.0.0",
  );
  const environment = {
    FAKE_ADOPT_SOURCE: repository.path,
    STUB_RESOLVED_COMMIT: releaseCommit,
    STUB_RELEASES: JSON.stringify([
      [
        { tag_name: "v1.1.0", draft: false, prerelease: false },
        { tag_name: "v0.99.0", draft: true, prerelease: false },
      ],
      [
        { tag_name: "v0.9.0", draft: false, prerelease: false },
        { tag_name: "v0.8.0", draft: false, prerelease: false },
        { tag_name: "v0.10.0", draft: false, prerelease: true },
        { tag_name: "v0.11.0-rc.1", draft: false, prerelease: false },
      ],
    ]),
    STUB_PREVIOUS_COMMIT: previousCommit,
  };
  return { ...repository, releaseCommit, environment };
}

export const protocolProfiles = ["standard", "factory", "workbench"];

export const setupDeclaration = "github-repository-configuration";

export function protocolManifest(actions, minimumCli = "11.0.0") {
  const declarations = {
    [setupDeclaration]: {
      kind: "file",
      fixes: actions.map((id) => ({ id, "remote-setup": {} })),
    },
  };
  // JSON is a subset of YAML. These minimal manifests give the CLI stub
  // the action identities for the selected tag and profile.
  return JSON.stringify({
    format: "repo-standards/v2",
    requires: { "repo-standards": `>=${minimumCli}` },
    profiles: {
      standard: { declarations },
      factory: { declarations },
      workbench: { declarations: {} },
    },
  });
}

// Runs the update check for v1.0.0 with the fake adoption's scenario, and
// returns its result with the answers of each adopt call. The previous release
// declares `previousProfiles`, by default the standard and factory profiles,
// and `release` optionally replaces release files and the previous CLI floor.
/**
 * @param {any} t
 * @param {string} scenario
 * @param {Record<string, string>} [overrides]
 * @param {string[]} [previousProfiles]
 * @param {{ documents?: Record<string, string>, previousFloor?: string, previousManifest?: string }} [release]
 */
export function checkUpdate(
  t,
  scenario,
  overrides = {},
  previousProfiles = undefined,
  {
    documents = {},
    previousFloor = undefined,
    previousManifest = undefined,
  } = {},
) {
  const { run, releaseCommit, environment } = taggedRelease(
    t,
    documents,
    previousProfiles,
    previousFloor,
    previousManifest,
  );
  const log = join(
    mkdtempSync(join(tmpdir(), "repo-canon-adopt-log-")),
    "answers.jsonl",
  );
  t.after(() => rmSync(dirname(log), { recursive: true, force: true }));
  writeFileSync(log, "");
  const result = run("check-update.mjs", ["v1.0.0", releaseCommit], {
    ...environment,
    FAKE_ADOPT: scenario,
    FAKE_ADOPT_LOG: log,
    ...overrides,
  });
  const calls = readFileSync(log, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return { ...result, calls };
}
