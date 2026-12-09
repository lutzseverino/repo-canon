import { execFixtureGit } from "../../scripts/support/fixture-git.mjs";
import { parseStandards } from "../../scripts/standards-declarations.mjs";
// The `adopt` and `status` commands of a fake Repository Standards CLI, for
// release verification's fixture adoption. It walks the answers-file stages
// as the real `adopt` does: the template, the discovery scopes with the
// documentation and stack drafts proposed, the remote setup deferral and the inspection,
// the start, and the contextual assessments. `FAKE_ADOPT` selects a scenario:
// `complete` (the default), `blocked` (an inspection blocker), `undeferred`
// (a remote setup that is ready, so not offered for deferral),
// `confirmation` (a confirmation-required change), `unknown-question`,
// `failed-checks`, or `workbench-deferred` (a workbench status listing remote
// setup). The workbench profile starts on the inspection and completes
// without discovery, remote setup or contextual work. With
// `FAKE_ADOPT_SOURCE`, remote setup comes from the selected tag's manifest.
// `FAKE_EVALUATION` drops v1.0.0's `issue-contract-evaluation` action from the
// deferral question (`missing-question`) or the completed status
// (`missing-status`). From CLI 11, a fresh adoption of a project profile asks
// for its `checks` location once the profile is chosen. Each call's answers are appended to `FAKE_ADOPT_LOG` when it is set.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

const scenario = process.env.FAKE_ADOPT ?? "complete";
const updateScenario = process.env.FAKE_UPDATE ?? "complete";
const cliMajor = Number(process.env.STUB_CLI_VERSION?.split(".")[0]);
const supportsChecks = cliMajor >= 11;
const cli13 = process.env.STUB_CLI_VERSION === "13.0.0";
const updateCli = cliMajor >= 10;
const answersFormat = `repo-standards/answers/v${cli13 ? 3 : supportsChecks ? 2 : 1}`;
const statusFormat = `repo-standards/status/v${cli13 ? 11 : supportsChecks ? 10 : 9}`;
const checkSelection = supportsChecks ? { checks: "github" } : {};
const accounts = {
  id: "accounts",
  question: "Which platform accounts should the project record?",
  context: "Optional. Null or omission leaves every role unchanged.",
  details: {},
  answer: null,
};
const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
};
const project = option("--project") ?? process.cwd();
const statePath = join(project, ".repo-standards/fake-run.json");
const state = existsSync(statePath)
  ? JSON.parse(readFileSync(statePath, "utf8"))
  : null;
const save = (value) => {
  mkdirSync(dirname(statePath), { recursive: true });
  writeFileSync(statePath, JSON.stringify(value));
};
const source = "https://github.com/lutzseverino/repo-canon";
const remoteSetup = ["canonical-labels", "pull-request-integration"].map(
  (id) => ({
    declaration: "github-repository-configuration",
    id,
    reason: "No unambiguous github.com repository was found in Git remotes.",
  }),
);

// Protocol fixtures can serve the actions from the selected release tags.
function manifestSetup(version, profile) {
  const repository = process.env.FAKE_ADOPT_SOURCE;
  if (!repository) return remoteSetup;
  const manifest = parseStandards(
    execFixtureGit(["-C", repository, "show", `${version}:standards.yaml`], {
      encoding: "utf8",
    }),
  );
  const id = "github-repository-configuration";
  const declaration =
    manifest.profiles[profile].declarations[id] ??
    manifest.defaults?.declarations?.[id];
  if (declaration?.exclude) return [];
  return (declaration?.fixes ?? []).map(({ id }) => ({
    declaration: "github-repository-configuration",
    id,
    reason: remoteSetup[0].reason,
  }));
}

const evaluationScenario = process.env.FAKE_EVALUATION;
const withoutEvaluation = (setup) =>
  setup.filter(({ id }) => id !== "issue-contract-evaluation");
const offeredSetup = (version, setup) =>
  version === "v1.0.0" && evaluationScenario === "missing-question"
    ? withoutEvaluation(setup)
    : setup;

const draft = {
  coverage: "Drafted from the repository tree.",
  candidates: [
    {
      path: "docs/README.md",
      decision: "include",
      reason: "A file under the documentation root `docs`.",
      evidence: ["docs/README.md"],
    },
  ],
  unresolved: [],
};
const stackDraft = {
  coverage: "Drafted from manifests and workspace configuration.",
  candidates: [],
  unresolved: [],
  noScope: true,
};
const recordedDraft = {
  ...draft,
  coverage: "The previous adoption scope, proposed for validation.",
};
const drafts = {
  documentation: draft,
  ...Object.fromEntries(
    ["node", "astro", "vite"].map((stack) => [
      `typescript-${stack}-stack`,
      stackDraft,
    ]),
  ),
};

function print(report, status = 1) {
  process.stdout.write(`${JSON.stringify(report)}\n`);
  process.exit(status);
}

function reject(message) {
  print({ valid: false, errors: [{ code: "FAKE_REJECTED", message }] });
}

if (args[0] === "status") {
  const status =
    state?.phase === "complete"
      ? {
          format: statusFormat,
          readyToCommit: !(
            state.version === "v1.0.0" &&
            updateCli &&
            updateScenario === "not-ready"
          ),
          readinessReasons: [],
          deferred:
            state.version === "v1.0.0" &&
            updateCli &&
            updateScenario === "undeferred"
              ? []
              : state.version === "v1.0.0" &&
                  evaluationScenario === "missing-status"
                ? withoutEvaluation(state.deferred)
                : state.deferred,
          selection: {
            cli: { version: process.env.STUB_CLI_VERSION },
            standards: {
              repository: source,
              version: state.version,
              commit:
                updateScenario === "wrong-commit" && updateCli
                  ? "0".repeat(40)
                  : process.env.STUB_RESOLVED_COMMIT,
            },
            profile: state.profile,
            ...checkSelection,
          },
          impact: {
            derived:
              updateScenario === "missing-line" && updateCli
                ? null
                : updateScenario === "multiline-action" && updateCli
                  ? "First action.\nSecond action."
                  : (state.line ??
                    "Exact update: the run asks for no contextual work."),
          },
        }
      : {
          format: statusFormat,
          readyToCommit: false,
          readinessReasons: ["No complete adoption is recorded."],
          deferred: [],
        };
  if (process.env.FAKE_ADOPT_LOG)
    appendFileSync(
      process.env.FAKE_ADOPT_LOG,
      JSON.stringify({ status }) + "\n",
    );
  print(status, 0);
}

const answersPath = option("--answers");
const submitted = answersPath
  ? JSON.parse(readFileSync(answersPath, "utf8"))
  : null;
const questions = submitted?.questions ?? [];
if (
  submitted &&
  state?.version === "v1.0.0" &&
  state.phase.startsWith("update-") &&
  updateCli
) {
  if (submitted.format !== answersFormat || submitted.source !== source)
    reject("The update answers must retain their protocol and source.");
  if (option("--standards-version") !== "v1.0.0")
    reject("Every update adopt call must select the candidate by its version.");
  if (process.env.FAKE_ADOPT_LOG)
    appendFileSync(
      process.env.FAKE_ADOPT_LOG,
      JSON.stringify({
        answersFormat: submitted.format,
        args,
        submitted,
        profile: state.profile,
      }) + "\n",
    );
}
const given = new Map(
  questions.map((question) => [question.id, question.answer]),
);
if (process.env.FAKE_ADOPT_LOG)
  appendFileSync(
    process.env.FAKE_ADOPT_LOG,
    `${JSON.stringify(Object.fromEntries(given))}\n`,
  );

const profile = state?.profile ?? given.get("profile") ?? null;
const workbench = profile === "workbench";
const discovered = workbench
  ? []
  : [
      "documentation",
      "github-repository-configuration",
      "project-readmes",
      "typescript-node-stack",
      "typescript-astro-stack",
      "typescript-vite-stack",
      ...(profile === "factory" ? ["factory-workflow"] : []),
    ];
const report = (outcome, asked, rest = {}) => ({
  format:
    process.env.STUB_CLI_VERSION === "6.0.0"
      ? "repo-standards/adopt/v1"
      : `repo-standards/adopt/v${cli13 ? 4 : supportsChecks ? 3 : 2}`,
  outcome,
  selection: {
    cli: process.env.STUB_CLI_VERSION,
    source,
    version: state?.version ?? given.get("version") ?? "v9.9.9",
    profile,
    platform: "github",
    ...checkSelection,
  },
  missing: asked
    .filter((question) => question.answer === null)
    .map((question) => question.id),
  blockers: [],
  answers: {
    format: answersFormat,
    source,
    questions: cli13 && outcome !== "complete" ? [...asked, accounts] : asked,
  },
  nextSteps: [],
  ...rest,
});

if (state?.phase === "complete" && !answersPath && updateCli) {
  const count = execFixtureGit(["-C", project, "rev-list", "--count", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const dirty = execFixtureGit(["-C", project, "status", "--porcelain"], {
    encoding: "utf8",
  }).trim();
  if (count !== "2" || dirty)
    reject("The previous adoption must be committed before the update.");
  if (args.join(" ") !== "adopt --standards-version v1.0.0 --json")
    reject(
      "The update must start selecting the candidate by its version, without other flags or answers.",
    );
  if (process.env.FAKE_ADOPT_LOG)
    appendFileSync(
      process.env.FAKE_ADOPT_LOG,
      JSON.stringify({ update: true, profile, args }) + "\n",
    );
  const line =
    updateScenario === "complete"
      ? "Exact update: the run asks for no contextual work."
      : "Contextual update: the run asks for contextual work on repository-readme, which needs review before it is committed.";
  const asksScopes =
    !workbench &&
    [
      "questions",
      "fallback-scope",
      "rejected-scope",
      "scope-repeat",
      "unknown-format",
    ].includes(updateScenario);
  const setup = workbench ? [] : manifestSetup("v1.0.0", profile);
  save({
    ...state,
    phase: asksScopes
      ? "update-questions"
      : ["contextual", "contextual-repeat", "extra-assessment"].includes(
            updateScenario,
          )
        ? "update-contextual"
        : "complete",
    version: "v1.0.0",
    deferred: setup,
    line,
  });
  const rest = {
    selection: {
      cli: process.env.STUB_CLI_VERSION,
      source,
      version: "v1.0.0",
      profile,
      platform: "github",
      ...checkSelection,
    },
    inspection: { summary: "## Adopter action\n\n" + line },
    ...(updateScenario === "unknown-format"
      ? { format: "repo-standards/adopt/v999" }
      : {}),
    ...(updateScenario === "complete-missing"
      ? { missing: ["scope:documentation"] }
      : {}),
  };
  if (updateScenario === "quota")
    print(
      report("blocked", [], {
        ...rest,
        blockers: [],
        run: {
          reason:
            "The GitHub API quota is exhausted. Retry at 2026-10-24T20:00:00Z.",
        },
      }),
    );
  if (updateScenario === "no-cause")
    print(report("blocked", [], { ...rest, blockers: undefined }));
  if (updateScenario === "all-diagnostics")
    print(
      report("blocked", [], {
        ...rest,
        missing: ["scope:documentation"],
        blockers: [{ message: "A blocker." }],
        failedChecks: [{ message: "A failed check." }],
        run: { reason: "The update could not continue." },
      }),
    );
  if (updateScenario === "blocked")
    print(
      report("blocked", [], { ...rest, blockers: [{ message: "A blocker." }] }),
    );
  if (asksScopes) {
    /** @type {{ id: string, answer: unknown, choices?: string[], details?: object }[]} */
    const asked = [
      {
        id: "scope:documentation",
        answer: recordedDraft,
        details: { unresolved: [], draft },
      },
      ...["node", "astro", "vite"].map((stack) => ({
        id: `scope:typescript-${stack}-stack`,
        answer: stackDraft,
        details: { unresolved: [] },
      })),
      {
        id: "remote-setup",
        answer: null,
        choices: ["defer", "resolve"],
        details: offeredSetup("v1.0.0", setup),
      },
    ];
    if (updateScenario === "fallback-scope")
      asked.push({ id: "scope:project-readmes", answer: null });
    print(
      report(
        "answers-required",
        [
          { id: "version", answer: "v1.0.0" },
          { id: "profile", answer: profile },
          ...asked,
          { id: "inspection", answer: "sha256:update" },
        ],
        { ...rest, missing: asked.map((entry) => entry.id) },
      ),
    );
  }
  if (["confirmation", "question", "checks"].includes(updateScenario))
    print(
      report(
        "answers-required",
        [
          {
            id:
              updateScenario === "confirmation"
                ? "confirmation"
                : updateScenario === "checks"
                  ? "checks"
                  : "surprise:documentation",
            answer: null,
          },
        ],
        rest,
      ),
    );
  if (
    [
      "contextual",
      "contextual-repeat",
      "extra-assessment",
      "missing-assessment",
      "failed-checks",
    ].includes(updateScenario)
  ) {
    const asked =
      updateScenario === "missing-assessment"
        ? []
        : [{ id: "assessment:repository-readme", answer: null }];
    if (updateScenario === "extra-assessment")
      asked.push({ id: "assessment:documentation", answer: null });
    print(
      report("contextual", asked, {
        ...rest,
        contextual: [{ id: "repository-readme" }],
        ...(updateScenario === "failed-checks"
          ? { failedChecks: [{ message: "A failed check." }] }
          : {}),
      }),
    );
  }
  if (updateScenario === "wrong-version") rest.selection.version = "v1.0.1";
  if (workbench && updateScenario === "workbench-deferred")
    save({ ...state, version: "v1.0.0", line, deferred: remoteSetup });
  if (workbench && updateScenario === "workbench-rules")
    mkdirSync(join(project, ".repo-standards/rules"));
  if (workbench && updateScenario === "workbench-github")
    mkdirSync(join(project, ".github"));
  print(report("complete", [], rest), updateScenario === "nonzero" ? 1 : 0);
}

if (state?.phase === "update-questions") {
  if (process.env.FAKE_UPDATE === "rejected-scope")
    reject("The CLI rejected the scope answer.");
  if (process.env.FAKE_UPDATE === "scope-repeat")
    print(
      report("answers-required", [{ id: "scope:documentation", answer: null }]),
    );
  if (
    process.env.FAKE_UPDATE === "fallback-scope" &&
    given.get("scope:project-readmes")?.candidates.length !== 0
  )
    reject("Missing fixture scope for a declaration without a draft.");
  for (const [id, expected] of Object.entries({
    documentation: recordedDraft,
    ...Object.fromEntries(
      ["node", "astro", "vite"].map((stack) => [
        `typescript-${stack}-stack`,
        stackDraft,
      ]),
    ),
  })) {
    if (JSON.stringify(given.get(`scope:${id}`)) !== JSON.stringify(expected))
      reject(`The ${id} scope must preserve its proposed answer unchanged.`);
  }
  if (given.get("remote-setup") !== "defer")
    reject("Remote setup must be deferred.");
  save({
    ...state,
    phase: "update-contextual",
    deferred: manifestSetup(state.version, profile),
  });
  print(
    report(
      "contextual",
      [{ id: "assessment:repository-readme", answer: null }],
      {
        contextual: [{ id: "repository-readme" }],
      },
    ),
  );
}

if (state?.phase === "update-contextual") {
  const requested =
    process.env.FAKE_UPDATE === "extra-assessment"
      ? ["repository-readme", "documentation"]
      : ["repository-readme"];
  if (
    questions.filter(({ id }) => id !== "accounts").length !==
      requested.length ||
    requested.some((id) => !given.has(`assessment:${id}`))
  )
    reject("Only the requested assessments may be submitted.");
  if (
    requested.some((id) => given.get(`assessment:${id}`).status !== "satisfied")
  )
    reject("Missing fixture assessment.");
  if (process.env.FAKE_UPDATE === "contextual-repeat")
    print(
      report("contextual", [
        { id: "assessment:repository-readme", answer: null },
      ]),
    );
  save({ ...state, phase: "complete" });
  print(report("complete", []), 0);
}

if (state === null) {
  if (!answersPath) {
    const git = (...gitArgs) =>
      execFixtureGit(["-C", project, ...gitArgs], {
        encoding: "utf8",
      }).trim();
    if (
      git("rev-list", "--count", "HEAD") !== "1" ||
      git("status", "--porcelain")
    )
      reject("The fixture must be one clean commit.");
    if (
      !existsSync(join(project, "README.md")) &&
      !existsSync(join(project, "index.md"))
    )
      reject("The fixture has neither README.md nor a workbench index.md.");
  }
  const asked = [
    {
      id: "version",
      question: "Version?",
      answer: given.get("version") ?? "v9.9.9",
    },
    {
      id: "profile",
      question: "Profile?",
      answer: given.get("profile") ?? null,
    },
  ];
  if (scenario === "unknown-question")
    asked.push({ id: "surprise", question: "Unknown?", answer: null });
  if (supportsChecks && profile !== null && !workbench) {
    const checks = given.get("checks") ?? null;
    if (checks !== null && checks !== "github")
      reject(`The fixture must select github, not ${checks}.`);
    asked.push({
      id: "checks",
      question: "Where does the project run its checks?",
      choices: ["github", "runner", "self-reported"],
      answer: checks,
    });
  }
  if (
    !answersPath ||
    profile === null ||
    asked.some((question) => question.answer === null)
  )
    print(report("answers-required", asked), answersPath ? 1 : 0);

  const missing = [];
  for (const id of discovered) {
    const answer = given.get(`scope:${id}`) ?? drafts[id] ?? null;
    if (given.get(`scope:${id}`) == null) missing.push(`scope:${id}`);
    asked.push({
      id: `scope:${id}`,
      question: "Scope?",
      details: { unresolved: [] },
      answer,
    });
  }
  const complete = missing.length === 0;
  if (complete && scenario === "blocked")
    print(
      report("blocked", asked, {
        blockers: [
          {
            code: "DIRTY_PROJECT",
            message: "The project has uncommitted changes.",
          },
        ],
      }),
    );
  const version = given.get("version");
  const setup = workbench ? [] : manifestSetup(version, profile);
  if (complete && !workbench) {
    asked.push({
      id: "remote-setup",
      question: "Defer?",
      choices: ["defer", "resolve"],
      details:
        scenario === "undeferred"
          ? setup.slice(0, 1)
          : offeredSetup(version, setup),
      answer: given.get("remote-setup") ?? null,
    });
    if (scenario === "confirmation")
      asked.push({
        id: "confirmation",
        question: "Does the maintainer confirm discarding these edits?",
        context: "The run replaces README.md, discarding its edits.",
        answer: given.get("confirmation") ?? null,
      });
  }
  const identity = complete ? "sha256:complete" : "sha256:draft";
  asked.push({ id: "inspection", question: "Inspection?", answer: identity });
  if (given.get("inspection") !== identity) missing.push("inspection");
  const result = report("answers-required", asked);
  result.missing = [...new Set([...result.missing, ...missing])];
  if (result.missing.length > 0) print(result);

  save({
    phase: workbench ? "complete" : "contextual",
    version,
    profile,
    deferred:
      workbench && scenario === "workbench-deferred"
        ? remoteSetup
        : given.get("remote-setup") === "defer"
          ? setup
          : [],
  });
  if (workbench) print(report("complete", []), 0);
  print(contextual(false));
}

function contextual(advance) {
  const declarations = [
    ...discovered,
    "repository-license",
    "repository-readme",
    ...(profile === "factory" ? ["factory-sandbox-image"] : []),
  ];
  const asked = declarations.map((id) => ({
    id: `assessment:${id}`,
    question: "Satisfied?",
    answer: advance ? (given.get(`assessment:${id}`) ?? null) : null,
  }));
  return report("contextual", asked, {
    contextual: declarations.map((id) => ({ id, allowedTargets: [] })),
  });
}

const renewed = contextual(true);
if (renewed.missing.length > 0) print(renewed);
for (const { id, answer } of renewed.answers.questions) {
  if (id === "accounts") continue;
  const name = id.slice("assessment:".length);
  if (answer.status !== "satisfied" || !answer.evidence?.length)
    reject(`The ${name} assessment is not a satisfied judgment with evidence.`);
  if (discovered.includes(name) !== Boolean(answer.scopeValidity))
    reject(
      `The ${name} assessment's scopeValidity does not match its discovery.`,
    );
}
if (scenario === "failed-checks")
  print({
    ...renewed,
    failedChecks: [
      {
        declaration: "repository-readme",
        id: "repository-readme-structure",
        message:
          "Make the Repository README description after its title one sentence.",
      },
    ],
  });
save({ ...state, phase: "complete" });
print(report("complete", []), 0);
