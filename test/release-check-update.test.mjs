import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { assessments as adoptionAssessments } from "../scripts/release/adoption-fixture.mjs";
import {
  developmentDocuments,
  releaseManifest,
  releaseProfiles,
  evaluationRelease,
  publishedRelease,
  protocolProfiles,
  setupDeclaration,
  protocolManifest,
  adoptionRun,
  verifyAdoption,
} from "./helpers/release-scripts.mjs";

test("release:check-update accepts published CLI 11 update reports for every profile", (t) => {
  const { status, output } = checkUpdate(
    t,
    "complete",
    {
      STUB_NEWEST_CLI: "11.0.0",
    },
    ["standard", "factory", "workbench"],
  );
  assert.equal(status, 0, output);
  for (const profile of ["standard", "factory", "workbench"])
    assert.match(
      output,
      new RegExp(
        `pass: CLI 6\\.0\\.0 adopted v0\\.9\\.0; CLI 11\\.0\\.0 updated to v1\\.0\\.0 with the ${profile} profile; questions none; outcome complete`,
      ),
    );
});

test("release:verify and release:check-update inspect, adopt and update at github with a CLI 11.0.0 baseline", (t) => {
  const release = {
    previousFloor: "11.0.0",
    documents: {
      "docs/usage/adopt-repo-canon.md":
        "See the CLI's [adoption guide](https://github.com/lutzseverino/repo-standards/blob/v11.0.0/docs/usage/guides/adopt.md).\n",
      "standards.yaml": releaseManifest("11.0.0", releaseProfiles),
      ...developmentDocuments("11.0.0"),
    },
  };
  const results = [verifyAdoption, checkUpdate].map((run) =>
    run(
      t,
      "complete",
      { STUB_CLI_VERSION: "11.0.0", STUB_NEWEST_CLI: "11.0.0" },
      ["standard", "factory", "workbench"],
      release,
    ),
  );
  for (const { status, output } of results) assert.equal(status, 0, output);
  const output = results.map((result) => result.output).join("\n");
  const calls = results.flatMap((result) => result.calls);
  for (const profile of ["standard", "factory", "workbench"]) {
    assert.match(
      output,
      new RegExp(
        `pass: CLI 11\\.0\\.0 inspected v1\\.0\\.0 .* with the ${profile} profile`,
      ),
    );
    assert.match(
      output,
      new RegExp(
        `pass: CLI 11\\.0\\.0 adopted v1\\.0\\.0 with the ${profile} profile`,
      ),
    );
    assert.match(
      output,
      new RegExp(
        `pass: CLI 11\\.0\\.0 adopted v0\\.9\\.0; CLI 11\\.0\\.0 updated to v1\\.0\\.0 with the ${profile} profile; questions none; outcome complete`,
      ),
    );
  }
  // The release and its baseline each answer `checks` for both project
  // profiles; the workbench profile offers one location and asks none.
  for (const version of ["v1.0.0", "v0.9.0"]) {
    const started = calls.filter(
      (answers) =>
        answers.version === version && answers.inspection === "sha256:complete",
    );
    assert.deepEqual(
      started.map((answers) => [answers.profile, answers.checks]),
      [
        ["standard", "github"],
        ["factory", "github"],
        ["workbench", undefined],
      ],
      version,
    );
  }
});

test("release:check-update updates from the previous stable release per profile using the newest CLI", (t) => {
  const { status, output, calls } = checkUpdate(t, "complete");

  assert.equal(status, 0, output);
  assert.match(output, /the update to v1\.0\.0 verified at [0-9a-f]{40}\./);
  const updates = calls.filter((entry) => entry.update);
  assert.deepEqual(
    updates.map((entry) => entry.profile),
    ["standard", "factory"],
  );
  for (const entry of updates)
    assert.deepEqual(
      entry.args,
      ["adopt", "--standards-version", "v1.0.0", "--json"],
      "the unpublished candidate is selected by its version",
    );
  for (const profile of ["standard", "factory"]) {
    assert.match(
      output,
      new RegExp(
        `pass: CLI 6\\.0\\.0 adopted v0\\.9\\.0; CLI 10\\.0\\.0 updated to v1\\.0\\.0 with the ${profile} profile.*outcome complete`,
      ),
    );
  }
  assert.match(
    output,
    /Adopter action: Exact update: the run asks for no contextual work\./,
  );
  assert.match(
    output,
    /skip: v0\.9\.0 declares no workbench profile, so no workbench adoption precedes v1\.0\.0 to update\./,
  );
  assert.equal(
    calls.filter(
      (answers) =>
        answers.version === "v0.9.0" &&
        answers.inspection === "sha256:complete",
    ).length,
    2,
  );
});

test("release:check-update updates the workbench profile once the previous release declares it", (t) => {
  const { status, output, calls } = checkUpdate(t, "complete", {}, [
    "standard",
    "factory",
    "workbench",
  ]);

  assert.equal(status, 0, output);
  assert.match(
    output,
    /pass: CLI 6\.0\.0 adopted v0\.9\.0; CLI 10\.0\.0 updated to v1\.0\.0 with the workbench profile; questions none; outcome complete, ready to commit with no remote setup\./,
  );
  assert.doesNotMatch(output, /skip:/);
  const workbench = calls.find(
    (answers) => answers.update && answers.profile === "workbench",
  );
  assert.deepEqual(workbench.args, [
    "adopt",
    "--standards-version",
    "v1.0.0",
    "--json",
  ]);
});

test("CLI 13.0.0: release:check-update resumes adopt/v4 and verifies status/v11 for each profile", (t) => {
  const candidateActions = [
    "canonical-labels",
    "pull-request-integration",
    "issue-contract-evaluation",
  ];
  const { status, output, calls } = checkUpdate(
    t,
    "complete",
    { STUB_NEWEST_CLI: "13.0.0", FAKE_UPDATE: "questions" },
    protocolProfiles,
    {
      previousManifest: protocolManifest(
        candidateActions.slice(0, 2),
        "13.0.0",
      ),
      documents: {
        "standards.yaml": protocolManifest(candidateActions, "13.0.0"),
      },
    },
  );
  assert.equal(status, 0, output);
  const setupIds = (entries) =>
    entries.map(({ declaration, id }) => `${declaration}/${id}`);
  const expected = candidateActions.map((id) => `${setupDeclaration}/${id}`);
  const completions = calls.flatMap((entry) =>
    entry.status ? [entry.status] : [],
  );
  assert.equal(
    completions.length,
    6,
    "baseline and completed update per profile",
  );

  for (const profile of protocolProfiles) {
    const [baseline, candidate] = completions.filter(
      (status) => status.selection.profile === profile,
    );
    assert.equal(baseline.selection.standards.version, "v0.9.0");
    assert.equal(baseline.selection.cli.version, "13.0.0");
    assert.equal(baseline.format, "repo-standards/status/v11");
    assert.equal(baseline.readyToCommit, true);
    const baselineStart = calls.find(
      (answers) =>
        answers.version === "v0.9.0" &&
        answers.profile === profile &&
        answers.inspection === "sha256:complete",
    );
    assert.equal(baselineStart?.accounts, null, profile);
    assert.equal(candidate.selection.standards.version, "v1.0.0");
    assert.equal(candidate.format, "repo-standards/status/v11");
    assert.equal(candidate.readyToCommit, true);
    const rounds = calls.filter(
      (entry) => entry.submitted && entry.profile === profile,
    );
    if (profile === "workbench") {
      assert.equal(rounds.length, 0);
      assert.deepEqual(setupIds(baseline.deferred), []);
      assert.deepEqual(setupIds(candidate.deferred), []);
      assert.match(
        output,
        /workbench profile; questions none; outcome complete, ready to commit with no remote setup/,
      );
      continue;
    }

    assert.deepEqual(setupIds(baseline.deferred), expected.slice(0, 2));
    assert.deepEqual(setupIds(candidate.deferred), expected);
    assert.equal(rounds.length, 2);
    for (const { submitted } of rounds) {
      assert.equal(submitted.format, "repo-standards/answers/v3");
      assert.deepEqual(
        submitted.questions.find(({ id }) => id === "accounts"),
        {
          id: "accounts",
          question: "Which platform accounts should the project record?",
          context: "Optional. Null or omission leaves every role unchanged.",
          details: {},
          answer: null,
        },
      );
    }
    const scope = rounds[0].submitted.questions;
    const deferral = scope.find(({ id }) => id === "remote-setup");
    assert.deepEqual(deferral.choices, ["defer", "resolve"]);
    assert.deepEqual(setupIds(deferral.details), expected);
    assert.equal(deferral.answer, "defer");
    assert.equal(
      scope.find(({ id }) => id === "inspection").answer,
      "sha256:update",
    );
    assert.equal(
      scope.find(({ id }) => id === "scope:documentation").answer.coverage,
      "The previous adoption scope, proposed for validation.",
    );
    assert.deepEqual(
      rounds[1].submitted.questions.find(
        ({ id }) => id === "assessment:repository-readme",
      ).answer,
      adoptionAssessments["repository-readme"],
    );
    assert.match(
      output,
      new RegExp(
        `with the ${profile} profile; questions .*assessment:repository-readme; outcome complete.*Adopter action: Contextual update:`,
      ),
    );
  }
});

for (const newest of ["10.0.0", "11.0.0"]) {
  for (const scenario of ["questions", "fallback-scope"]) {
    test(`CLI ${newest}: release:check-update answers renewed scope, new discovery and remote setup questions (${scenario})`, (t) => {
      const { status, output, calls } = checkUpdate(t, "complete", {
        STUB_NEWEST_CLI: newest,
        FAKE_UPDATE: scenario,
      });
      assert.equal(status, 0, output);
      const protocols = calls.filter((entry) => entry.answersFormat);
      assert.equal(protocols.length, 4);
      for (const entry of protocols) {
        assert.deepEqual(entry.args.slice(0, 3), [
          "adopt",
          "--standards-version",
          "v1.0.0",
        ]);
        assert.ok(entry.args.includes("--answers"));
      }
      for (const entry of protocols)
        assert.equal(
          entry.answersFormat,
          newest === "11.0.0"
            ? "repo-standards/answers/v2"
            : "repo-standards/answers/v1",
        );
      for (const id of [
        "scope:documentation",
        "scope:typescript-node-stack",
        "scope:typescript-astro-stack",
        "scope:typescript-vite-stack",
        "remote-setup",
        "assessment:repository-readme",
      ])
        assert.match(output, new RegExp(id));
      const submitted = calls.filter(
        (entry) =>
          entry["scope:documentation"] &&
          entry["scope:typescript-node-stack"] &&
          entry["scope:typescript-astro-stack"] &&
          entry["scope:typescript-vite-stack"] &&
          entry["remote-setup"] === "defer" &&
          entry.inspection === "sha256:update",
      );
      assert.equal(
        submitted.length,
        2,
        "one scope and deferral submission per profile",
      );
      for (const entry of submitted) {
        assert.equal(
          entry["scope:documentation"].coverage,
          "The previous adoption scope, proposed for validation.",
        );
        for (const stack of ["node", "astro", "vite"])
          assert.equal(entry[`scope:typescript-${stack}-stack`].noScope, true);
        if (scenario === "fallback-scope")
          assert.deepEqual(entry["scope:project-readmes"].candidates, []);
      }
    });
  }

  for (const scenario of ["contextual", "extra-assessment"]) {
    test(`CLI ${newest}: release:check-update submits requested contextual assessments (${scenario}) and requires completion`, (t) => {
      const { status, output, calls } = checkUpdate(t, "complete", {
        STUB_NEWEST_CLI: newest,
        FAKE_UPDATE: scenario,
      });
      assert.equal(status, 0, output);
      const protocols = calls.filter((entry) => entry.answersFormat);
      assert.equal(protocols.length, 2);
      for (const entry of protocols)
        assert.equal(
          entry.answersFormat,
          newest === "11.0.0"
            ? "repo-standards/answers/v2"
            : "repo-standards/answers/v1",
        );
      assert.match(
        output,
        /outcome complete.*Adopter action: Contextual update: the run asks for contextual work on repository-readme/,
      );
      assert.equal(calls.filter((entry) => entry.update).length, 2);
      const submitted = calls.filter(
        (entry) =>
          entry["assessment:repository-readme"] &&
          Object.keys(entry).length ===
            (scenario === "extra-assessment" ? 2 : 1),
      );
      assert.equal(
        submitted.length,
        2,
        "one assessment submission per profile",
      );
      if (scenario === "extra-assessment") {
        for (const entry of submitted)
          assert.deepEqual(
            entry["assessment:documentation"],
            adoptionAssessments.documentation,
          );
      }
    });
  }

  test(`CLI ${newest}: release:check-update reports a stopped update's quota reason and retry time`, (t) => {
    const { status, output } = checkUpdate(t, "complete", {
      STUB_NEWEST_CLI: newest,
      FAKE_UPDATE: "quota",
    });
    assert.equal(status, 1, output);
    assert.match(
      output,
      /the update stopped with outcome blocked; missing none\. The GitHub API quota is exhausted\. Retry at 2026-10-24T20:00:00Z\./,
    );
  });

  test(`CLI ${newest}: release:check-update reports a stopped update without optional cause fields`, (t) => {
    const { status, output } = checkUpdate(t, "complete", {
      STUB_NEWEST_CLI: newest,
      FAKE_UPDATE: "no-cause",
    });
    assert.equal(status, 1, output);
    assert.match(
      output,
      /the update stopped with outcome blocked; missing none\./,
    );
    assert.doesNotMatch(output, /undefined|TypeError/);
  });

  test(`CLI ${newest}: release:check-update preserves blockers, failed checks and the update stop reason together`, (t) => {
    const { status, output } = checkUpdate(t, "complete", {
      STUB_NEWEST_CLI: newest,
      FAKE_UPDATE: "all-diagnostics",
    });
    assert.equal(status, 1, output);
    assert.match(output, /outcome blocked; missing scope:documentation\./);
    assert.match(output, /A blocker\./);
    assert.match(output, /A failed check\./);
    assert.match(output, /The update could not continue\./);
  });
}

for (const newest of ["10.0.0", "11.0.0", "13.0.0"]) {
  for (const [scenario, message] of /** @type {[string, RegExp][]} */ ([
    [
      "unknown-format",
      /unsupported adopt report:.*repo-standards\/adopt\/v999/,
    ],
    ["checks", /unexpected question checks/],
    ["complete-missing", /complete update exited 0 with open questions/],
    ["rejected-scope", /CLI rejected the scope answer/],
    ["scope-repeat", /stopped again after answering scope:documentation/],
    ["question", /unexpected question surprise:documentation/],
    ["confirmation", /confirmation-required change/],
    ["blocked", /the update has blockers or failed checks:.*A blocker\./],
    [
      "failed-checks",
      /the update has blockers or failed checks:.*A failed check\./,
    ],
    ["missing-assessment", /stopped with outcome contextual/],
    ["nonzero", /the complete update exited 1/],
    ["not-ready", /status does not report the run ready to commit/],
    ["undeferred", /status does not list remote setup/],
    ["wrong-version", /the update selected/],
    ["wrong-commit", /the ready status does not identify the verified release/],
    ["missing-line", /did not report a derived adopter-action line/],
    ["multiline-action", /did not report a derived adopter-action line/],
  ])) {
    test(`CLI ${newest}: release:check-update fails an update with ${scenario}`, (t) => {
      const { status, output, calls } = checkUpdate(t, "complete", {
        STUB_NEWEST_CLI: newest,
        FAKE_UPDATE: scenario,
      });
      assert.notEqual(status, 0, output);
      assert.match(output, message);
      assert.equal(calls.filter((entry) => entry.update).length, 2);
      if (scenario === "unknown-format") {
        assert.ok(!calls.some((entry) => entry.submitted));
        assert.ok(
          !calls.some(
            (entry) => entry.status?.selection.standards.version === "v1.0.0",
          ),
        );
        assert.doesNotMatch(output, /pass:/);
      }
      assert.ok(
        !calls.some(
          (entry) =>
            entry["assessment:repository-readme"] &&
            Object.keys(entry).length === 1,
        ),
        "never answers unexpected stops",
      );
    });
  }

  test(`CLI ${newest}: release:check-update fails if submitting the named contextual assessments does not complete`, (t) => {
    const { status, output } = checkUpdate(t, "complete", {
      STUB_NEWEST_CLI: newest,
      FAKE_UPDATE: "contextual-repeat",
    });
    assert.notEqual(status, 0, output);
    assert.match(
      output,
      /stopped again after answering assessment:repository-readme/,
    );
  });
}

for (const [scenario, message] of /** @type {[string, RegExp][]} */ ([
  ["workbench-deferred", /the workbench profile has none/],
  [
    "workbench-rules",
    /the workbench adoption installed \.repo-standards\/rules/,
  ],
  ["workbench-github", /the workbench adoption installed \.github/],
])) {
  test(`CLI 13.0.0: release:check-update rejects ${scenario} in the completed workbench update`, (t) => {
    const { status, output } = checkUpdate(
      t,
      "complete",
      { STUB_NEWEST_CLI: "13.0.0", FAKE_UPDATE: scenario },
      ["workbench"],
    );
    assert.equal(status, 1, output);
    assert.match(output, message);
  });
}

test("release:check-update fails when no previous stable release is published", (t) => {
  const { status, output } = checkUpdate(t, "complete", {
    STUB_RELEASES: "[]",
  });
  assert.notEqual(status, 0, output);
  assert.match(output, /no published stable release precedes v1\.0\.0/);
});

// Runs release:check-update before v1.0.0 is published: its annotated tag is
// pushed, but GitHub has no v1.0.0 release.
function checkUpdate(
  t,
  scenario,
  overrides = {},
  previousProfiles = undefined,
  release = {},
) {
  return adoptionRun(
    t,
    "check-update.mjs",
    scenario,
    (environment) => ({
      STUB_RELEASE: "",
      STUB_RELEASES: JSON.stringify(
        JSON.parse(environment.STUB_RELEASES).map((page) =>
          page.filter((release) => release.tag_name !== "v1.0.0"),
        ),
      ),
      ...overrides,
    }),
    previousProfiles,
    release,
  );
}

for (const [command, run] of Object.entries({
  "release:verify": verifyAdoption,
  "release:check-update": checkUpdate,
})) {
  test(`${command} reports all three candidate deferrals for Standard and Factory`, (t) => {
    const { status, output } = run(
      t,
      "complete",
      run === checkUpdate ? { FAKE_UPDATE: "questions" } : {},
      releaseProfiles,
      evaluationRelease,
    );

    assert.equal(status, 0, output);
    for (const profile of ["standard", "factory"])
      assert.match(
        output,
        new RegExp(
          `with the ${profile} profile.*remote setup github-repository-configuration/canonical-labels and ` +
            "github-repository-configuration/pull-request-integration and " +
            "github-repository-configuration/issue-contract-evaluation deferred",
        ),
      );
    assert.match(output, /with the workbench profile.*with no remote setup/);
  });

  test(`${command} rejects completed status missing the candidate's evaluation deferral`, (t) => {
    const { status, output } = run(
      t,
      "complete",
      {
        FAKE_EVALUATION: "missing-status",
      },
      undefined,
      evaluationRelease,
    );

    assert.notEqual(status, 0, output);
    for (const profile of ["standard", "factory"])
      assert.match(
        output,
        new RegExp(
          `the ${profile} .* failed: status does not list remote setup github-repository-configuration/issue-contract-evaluation as deferred`,
        ),
      );
  });
}

test("release:check-update rejects a missing evaluation deferral in the candidate question", (t) => {
  const { status, output, calls } = checkUpdate(
    t,
    "complete",
    {
      FAKE_EVALUATION: "missing-question",
      FAKE_UPDATE: "questions",
    },
    undefined,
    evaluationRelease,
  );

  assert.notEqual(status, 0, output);
  for (const profile of ["standard", "factory"])
    assert.match(
      output,
      new RegExp(
        `the ${profile} update .* failed: the inspection offers no deferral of remote setup github-repository-configuration/issue-contract-evaluation`,
      ),
    );
  assert.ok(!calls.some((entry) => entry.inspection === "sha256:update"));
});

test("release:check-update requires a deferral question when the candidate adds evaluation", (t) => {
  const { status, output } = checkUpdate(
    t,
    "complete",
    { FAKE_EVALUATION: "complete", FAKE_UPDATE: "complete" },
    undefined,
    evaluationRelease,
  );

  assert.notEqual(status, 0, output);
  for (const profile of ["standard", "factory"])
    assert.match(
      output,
      new RegExp(
        `the ${profile} update .* failed: the update offered no deferral question for new remote setup github-repository-configuration/issue-contract-evaluation`,
      ),
    );
});

for (const [name, script] of [
  ["release:verify", "verify.mjs"],
  ["release:check-update", "check-update.mjs"],
]) {
  test(`${name} rejects a version that is not a stable release tag`, (t) => {
    const { run, releaseCommit, environment } = publishedRelease(t);

    const { status, output } = run(
      script,
      ["v1.0.0-rc.1", releaseCommit],
      environment,
    );

    assert.notEqual(status, 0);
    assert.match(
      output,
      /v1\.0\.0-rc\.1 is not a stable release version such as v1\.2\.3/,
    );
  });
}
