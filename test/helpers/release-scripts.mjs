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
// reports the declarations a commit's `declarations.json` lists and delegates
// `adopt` and `status` to the fake adoption, and the `gh` stub reports the
// release state it is given.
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
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const [command, subcommand, ...rest] = process.argv.slice(2);
if (command === 'source' && subcommand === 'validate') {
  const declarations = JSON.parse(readFileSync(join(rest[0], 'declarations.json'), 'utf8'));
  if (declarations === 'invalid') {
    console.log(JSON.stringify({ valid: false, errors: [{ message: 'Stub rejected the source.' }] }));
    process.exit(1);
  }
  console.log(JSON.stringify({ valid: true, errors: [], profiles: { standard: { declarations } } }));
} else if (command === 'inspect') {
  const args = process.argv.slice(2);
  const version = args[args.indexOf('--standards-version') + 1];
  const profile = args[args.indexOf('--profile') + 1];
  const checks = args.includes('--checks') ? args[args.indexOf('--checks') + 1] : undefined;
  const supportsChecks = Number(process.env.STUB_CLI_VERSION.split('.')[0]) >= 11;
  if (supportsChecks ? profile !== 'workbench' && checks !== 'github' : checks !== undefined) {
    console.error(checks === undefined ? 'Profile offers several check-locations. Select one with --checks.' : 'Unknown option --checks');
    process.exit(1);
  }
  console.log(JSON.stringify({
    format: 'repo-standards/inspection/v9',
    remoteSetup: [],
    selection: {
      cli: { version: process.env.STUB_CLI_VERSION },
      standards: { version: process.env.STUB_INSPECTION_VERSION || version, commit: process.env.STUB_RESOLVED_COMMIT },
      profile: process.env.STUB_INSPECTION_PROFILE || profile,
    },
    ...(profile === 'workbench'
      ? { resolved: { declarations: [{ id: 'agent-guidance' }] } }
      : { sourceResolved: { declarations: [{ id: 'agent-guidance' }] }, resolved: { declarations: [] } }),
    ...JSON.parse(process.env.STUB_INSPECTION_FIELDS || '{}'),
  }));
} else if (command === '--version') {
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
} else if (args[0] === 'release' && args[1] === 'view' && process.env.STUB_RELEASE) {
  console.log(process.env.STUB_RELEASE);
} else {
  console.error('release not found');
  process.exit(1);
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
  const prefix = join(base, "cli");
  const bin = join(base, "bin");
  executable(join(prefix, "node_modules/.bin/repo-standards"), cliStub);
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
  git("init", "--quiet", "--bare", join(base, "origin.git"));
  git("remote", "add", "origin", join(base, "origin.git"));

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
    git("commit", "--quiet", "--message", message);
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
          REPO_STANDARDS_PREFIX: prefix,
          STUB_CLI_VERSION: "7.0.0",
          ...environment,
        },
      },
    );
    return { status: child.status, output: `${child.stdout}${child.stderr}` };
  };

  return { path: repository, git, commit, run };
}

export const previousDeclarations = [
  { id: "kept", kind: "file", target: "kept.md", exact: "kept.md" },
  { id: "dropped", kind: "file", target: "dropped.md", exact: "dropped.md" },
  { id: "skill", kind: "skill", name: "skill", source: "skill" },
  {
    id: "checked",
    kind: "repository",
    guidance: "guidance.md",
    rules: "rules.md",
    checks: [{ id: "check", run: { script: "check.mjs", resources: ["lib"] } }],
    fixes: [
      {
        id: "fix",
        run: { script: "fix.mjs" },
        "remote-setup": {
          probe: { run: { script: "probe.mjs", resources: ["probe-lib"] } },
        },
      },
    ],
    "discovery-script": {
      run: { script: "draft.mjs", resources: ["draft-lib"] },
    },
  },
];

// The development and authoring documents, each naming the CLI version given.
export function developmentDocuments(cliVersion) {
  return {
    "docs/development/README.md": `Install public Repository Standards CLI ${cliVersion}.\n`,
    "docs/development/source-profile.md": `Install \`@lutzseverino/repo-standards@${cliVersion}\` with Git 2.18.0.\n`,
    "authoring-notes.md": `Use installed public CLI ${cliVersion} as the current validation baseline.\n`,
  };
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

// A published v1.0.0 release; `documents` replaces files of its commit, and
// the previous release v0.9.0 declares `previousProfiles`.
export function publishedRelease(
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
      "declarations.json": previousDeclarations,
      "README.md":
        "Run `npx @lutzseverino/repo-standards adopt https://github.com/lutzseverino/repo-canon`.\n",
      "docs/usage/adopt-repo-canon.md":
        "See the CLI's [adoption guide](https://github.com/lutzseverino/repo-standards/blob/v7.0.0/docs/usage/adoption.md).\n",
      "standards.yaml": releaseManifest("7.0.0", releaseProfiles),
      ...developmentDocuments("7.0.0"),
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
  repository.git(
    "tag",
    "--annotate",
    "v1.0.1",
    "--message",
    "Repo Canon v1.0.1",
  );
  repository.git("tag", "v1.0.2");
  repository.git("push", "--quiet", "origin", "v1.0.0", "v1.0.1", "v1.0.2");
  const environment = {
    FAKE_ADOPT_SOURCE: repository.path,
    STUB_RELEASE: JSON.stringify({ isDraft: false, isPrerelease: false }),
    STUB_RESOLVED_COMMIT: releaseCommit,
    STUB_RELEASES: JSON.stringify([
      [
        { tag_name: "v1.0.0", draft: false, prerelease: false },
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

// Runs `script` for v1.0.0 with the fake adoption's scenario, and returns its
// result with the answers of each adopt call. The previous release declares
// `previousProfiles`, by default the standard and factory profiles, and
// `release` optionally replaces release files and the previous CLI floor.
/**
 * @param {any} t
 * @param {string} script
 * @param {string} scenario
 * @param {(environment: any) => Record<string, string>} overrides
 * @param {string[]} [previousProfiles]
 * @param {{ documents?: Record<string, string>, previousFloor?: string, previousManifest?: string }} [release]
 */
export function adoptionRun(
  t,
  script,
  scenario,
  overrides,
  previousProfiles = undefined,
  {
    documents = {},
    previousFloor = undefined,
    previousManifest = undefined,
  } = {},
) {
  const { run, releaseCommit, environment } = publishedRelease(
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
  const result = run(script, ["v1.0.0", releaseCommit], {
    ...environment,
    FAKE_ADOPT: scenario,
    FAKE_ADOPT_LOG: log,
    ...overrides(environment),
  });
  const calls = readFileSync(log, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return { ...result, calls };
}

export function verifyAdoption(
  t,
  scenario,
  overrides = {},
  previousProfiles = undefined,
  release = {},
) {
  return adoptionRun(
    t,
    "verify.mjs",
    scenario,
    () => overrides,
    previousProfiles,
    release,
  );
}
