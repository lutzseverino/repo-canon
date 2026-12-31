import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertProjectUnchanged,
  githubPrIntegrationSetup,
  setup as githubSetup,
} from "./helpers/github-setup.mjs";
import { snapshot } from "./helpers/operation.mjs";

const checkName = "PR metadata";
const rulesetName = "Repo Canon required PR checks";
const policyName = "Repo Canon PR metadata events";

function canonicalPolicy(overrides = {}) {
  return {
    id: 60,
    name: policyName,
    enforcement: "active",
    conditions: {
      workflow_path: {
        include: [".github/workflows/pr-metadata.yml"],
        exclude: [],
      },
    },
    rules: [
      {
        type: "restrict_action_events",
        parameters: { allowed_events: ["pull_request_target"] },
      },
    ],
    ...overrides,
  };
}

const matchingSettings = {
  allow_squash_merge: true,
  allow_merge_commit: false,
  allow_rebase_merge: false,
  squash_merge_commit_title: "PR_TITLE",
  squash_merge_commit_message: "PR_BODY",
};

function canonicalRuleset(overrides = {}) {
  return {
    id: 50,
    name: rulesetName,
    target: "branch",
    enforcement: "active",
    bypass_actors: [],
    conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] } },
    rules: [
      {
        type: "required_status_checks",
        parameters: {
          strict_required_status_checks_policy: true,
          required_status_checks: [{ context: checkName }],
        },
      },
    ],
    ...overrides,
  };
}

function classicProtection(statusChecks, overrides = {}) {
  return {
    url: "https://api.github.com/repos/acme/widgets/branches/main/protection",
    required_status_checks: statusChecks,
    enforce_admins: { enabled: true },
    required_pull_request_reviews: { required_approving_review_count: 2 },
    allow_force_pushes: { enabled: false },
    ...overrides,
  };
}

function setup(t, options) {
  return githubSetup(t, githubPrIntegrationSetup, {
    ...options,
    state: { policies: [canonicalPolicy()], ...options?.state },
  });
}

test("creates a missing public Actions event policy and reads it back, then repeats without writes", (t) => {
  const scenario = setup(t, { state: { policies: [] } });
  const before = snapshot(scenario.project.root);
  const first = scenario.invoke();
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.result.status, "changed");
  assert.match(first.result.message, /created Actions event policy/);
  assert.deepEqual(scenario.readState().policies, [
    canonicalPolicy({ id: 200 }),
  ]);
  assert.match(
    scenario.readState().requests.join("\n"),
    /GET repos\/acme\/widgets\/actions\/policies\/200/,
  );
  assert.deepEqual(scenario.readState().rulesets, [
    canonicalRuleset({ id: 100 }),
  ]);
  const mutations = scenario.readState().mutations;
  const repeat = scenario.invoke();
  assert.equal(repeat.result.status, "unchanged");
  assert.equal(scenario.readState().mutations, mutations);
  assertProjectUnchanged(before, scenario);
});

test("creates only the missing policy for an existing adopter", (t) => {
  const scenario = setup(t, {
    state: {
      policies: [],
      settings: matchingSettings,
      rulesets: [canonicalRuleset()],
    },
  });
  const outcome = scenario.invoke();
  assert.equal(outcome.result.status, "changed");
  assert.deepEqual(scenario.readState().mutationLog, [
    "create Actions event policy",
  ]);
});

test("confirms all policy differences before any writes and preserves unrelated policy on reconciliation", (t) => {
  const managed = canonicalPolicy({
    name: policyName.toUpperCase(),
    enforcement: "evaluate",
    conditions: {
      workflow_path: {
        include: ["legacy.yml"],
        exclude: [".github/workflows/*.yml", "other.yml"],
      },
    },
    rules: [
      {
        type: "restrict_action_events",
        parameters: { allowed_events: ["push"] },
      },
      {
        type: "restrict_actions_actors",
        parameters: { allowed_actors: [{ id: 7, type: "User" }] },
      },
    ],
  });
  const unrelated = canonicalPolicy({ id: 61, name: "Owner policy" });
  const scenario = setup(t, {
    state: { policies: [unrelated, managed], pageSize: 1 },
  });
  const refused = scenario.invoke();
  assert.equal(refused.result.status, "confirmation-required");
  for (const field of ["enforcement", "conditions", "rules"])
    assert.match(
      refused.result.message,
      new RegExp(`${field} is .*; the standard sets`),
    );
  assert.equal(scenario.readState().mutations ?? 0, 0);
  const confirmed = scenario.invoke({ overwriteAllowed: true });
  assert.equal(confirmed.result.status, "changed");
  assert.match(confirmed.result.message, /updated Actions event policy/);
  assert.deepEqual(scenario.readState().policies, [
    unrelated,
    canonicalPolicy({
      name: managed.name,
      conditions: {
        workflow_path: {
          include: ["legacy.yml", ".github/workflows/pr-metadata.yml"],
          exclude: ["other.yml"],
        },
      },
      rules: [
        {
          type: "restrict_action_events",
          parameters: { allowed_events: ["push", "pull_request_target"] },
        },
        managed.rules[1],
      ],
    }),
  ]);
  assert.equal(scenario.invoke().result.status, "unchanged");
});

test("asks about each existing managed policy setting, including absent fields", async (t) => {
  for (const overrides of [
    { enforcement: "disabled" },
    { conditions: { workflow_path: { include: ["other.yml"], exclude: [] } } },
    { rules: [] },
    {
      rules: [
        {
          type: "restrict_action_events",
          parameters: { allowed_events: ["push"] },
        },
      ],
    },
  ])
    await t.test(JSON.stringify(overrides), (st) => {
      const scenario = setup(st, {
        state: { policies: [canonicalPolicy(overrides)] },
      });
      assert.equal(scenario.invoke().result.status, "confirmation-required");
      assert.equal(scenario.readState().mutations ?? 0, 0);
      assert.equal(
        scenario.invoke({ overwriteAllowed: true }).result.status,
        "changed",
      );
    });
});

test("preserves all-workflow targeting when the managed policy omits workflow conditions", async (t) => {
  for (const conditions of [
    undefined,
    {},
    { owner_condition: { include: ["existing"] } },
  ])
    await t.test(JSON.stringify(conditions) ?? "absent conditions", (st) => {
      const managed = canonicalPolicy({ conditions });
      const scenario = setup(st, {
        state: {
          policies: [managed],
          settings: matchingSettings,
          rulesets: [canonicalRuleset()],
        },
      });
      assert.equal(scenario.invoke().result.status, "unchanged");
      assert.equal(scenario.readState().mutations ?? 0, 0);
      scenario.updateState({
        policies: [{ ...managed, enforcement: "disabled" }],
      });
      assert.equal(scenario.invoke().result.status, "confirmation-required");
      assert.equal(
        scenario.invoke({ overwriteAllowed: true }).result.status,
        "changed",
      );
      assert.deepEqual(
        scenario.readState().policies[0].conditions,
        conditions ?? {},
      );
    });
});

test("blocks ambiguous policy names even across list pages without writes", (t) => {
  const scenario = setup(t, {
    state: {
      pageSize: 1,
      policies: [
        canonicalPolicy(),
        canonicalPolicy({ id: 61, name: policyName.toUpperCase() }),
      ],
    },
  });
  const outcome = scenario.invoke({ overwriteAllowed: true });
  assert.equal(outcome.result.status, "blocked");
  assert.match(outcome.result.message, /multiple repository Actions policies/);
  assert.match(outcome.result.message, /cannot reconcile Actions event policy/);
  assert.doesNotMatch(outcome.result.message, /permission/);
  assert.equal(scenario.readState().mutations ?? 0, 0);
});

test("reports invalid managed policy shapes as reconciliation problems", async (t) => {
  for (const overrides of [
    { conditions: { workflow_path: { include: "invalid", exclude: [] } } },
    {
      conditions: { workflow_path: { include: [], exclude: ["~UNRESOLVED"] } },
    },
    { rules: "invalid" },
    { rules: [{ type: "restrict_action_events", parameters: {} }] },
  ])
    await t.test(JSON.stringify(overrides), (st) => {
      const scenario = setup(st, {
        state: { policies: [canonicalPolicy(overrides)] },
      });
      const outcome = scenario.invoke({ overwriteAllowed: true });
      assert.equal(outcome.result.status, "blocked");
      assert.match(
        outcome.result.message,
        /cannot reconcile Actions event policy/,
      );
      assert.doesNotMatch(outcome.result.message, /permission/);
      assert.equal(scenario.readState().mutations ?? 0, 0);
    });
});

test("blocks redacted policy API refusals without further writes and records partial effects", async (t) => {
  for (const at of ["list", "detail", "create", "update", "readback"]) {
    for (const status of [403, 404])
      await t.test(`${at} HTTP ${status}`, (st) => {
        const token = "fixture-policy-secret";
        const scenario = setup(st, {
          state: {
            token,
            policies:
              at === "create"
                ? []
                : [canonicalPolicy({ enforcement: "disabled" })],
            policyFailure: {
              at: ["create", "update"].includes(at) ? "write" : at,
              status,
              message: `Policy access denied: ${token}`,
            },
          },
        });
        const outcome = scenario.invoke({ overwriteAllowed: true });
        assert.equal(outcome.status, 0, outcome.stderr);
        assert.equal(outcome.result.status, "blocked");
        assert.match(outcome.result.message, new RegExp(`HTTP ${status}`));
        assert.match(
          outcome.result.message,
          /Actions policies support and Administration write permission/,
        );
        assert.ok(!JSON.stringify(outcome).includes(token));
        if (["create", "update"].includes(at)) {
          assert.deepEqual(scenario.readState().mutationLog, [
            "create required-check ruleset",
          ]);
          assert.match(
            outcome.result.message,
            /Confirmed partial effects: created required-check ruleset/,
          );
          assert.match(outcome.result.message, /squash merge settings remain/);
        } else if (at !== "readback")
          assert.equal(scenario.readState().mutations ?? 0, 0);
        const requests = scenario.readState().requests;
        assert.match(requests.at(-1), /actions\/policies/);
      });
  }
});

test("requires readback of active targeting and event allowance", async (t) => {
  for (const mismatch of ["enforcement", "conditions", "rules"])
    await t.test(mismatch, (st) => {
      const scenario = setup(st, {
        state: { policies: [], policyReadbackMismatch: mismatch },
      });
      const outcome = scenario.invoke();
      assert.equal(outcome.result.status, "blocked");
      assert.match(
        outcome.result.message,
        /GitHub did not confirm Actions event policy/,
      );
    });
});

test("names only pending work after a policy write or readback failure", async (t) => {
  for (const at of ["write", "readback"])
    for (const settingsMatch of [false, true])
      await t.test(`${at}, settings match: ${settingsMatch}`, (st) => {
        const scenario = setup(st, {
          state: {
            policies:
              at === "write"
                ? []
                : [canonicalPolicy({ enforcement: "disabled" })],
            ...(settingsMatch ? { settings: matchingSettings } : {}),
            policyFailure: { at, status: 403, message: "Policy access denied" },
          },
        });
        const outcome = scenario.invoke({ overwriteAllowed: true });
        assert.equal(outcome.result.status, "blocked");
        assert.match(
          outcome.result.message,
          /Confirmed partial effects: created required-check ruleset/,
        );
        if (at === "write") {
          assert.match(
            outcome.result.message,
            settingsMatch
              ? /Actions event policy remains; inspect remote state/
              : /Actions event policy and squash merge settings remain; inspect remote state/,
          );
          assert.doesNotMatch(
            outcome.result.message,
            /required-check[^.]*remain/,
          );
        } else {
          assert.match(outcome.result.message, /updated Actions event policy/);
          assert.match(
            outcome.result.message,
            /Actions event policy readback and required-check readback remain/,
          );
          assert.doesNotMatch(
            outcome.result.message,
            /Actions event policy and.*settings remain/,
          );
        }
      });
});

test("leaves private, internal and deferred repository policies completely alone", async (t) => {
  for (const scope of [
    { private: true },
    {
      private: true,
      forbidden: { protection: planLimit, rulesets: planLimit },
    },
    { visibility: "internal" },
    { workflow: "absent" },
  ])
    await t.test(JSON.stringify(scope), (st) => {
      const scenario = setup(st, { state: { ...scope, policies: [] } });
      const outcome = scenario.invoke();
      assert.equal(outcome.result.status, "changed");
      assert.ok(
        scenario
          .readState()
          .requests.every((request) => !request.includes("/actions/policies")),
      );
      assert.deepEqual(scenario.readState().policies, []);
    });
});

test("includes the pending policy when required-check enforcement fails", async (t) => {
  for (const kind of ["branch", "ruleset"])
    for (const settingsMatch of [false, true])
      await t.test(`${kind}, settings match: ${settingsMatch}`, (st) => {
        const scenario = setup(st, {
          state: {
            policies: [],
            failAtMutation: kind === "branch" ? 2 : 1,
            ...(settingsMatch ? { settings: matchingSettings } : {}),
            ...(kind === "branch"
              ? {
                  branchProtection: classicProtection({
                    strict: false,
                    contexts: ["build"],
                  }),
                }
              : {}),
          },
        });
        const outcome = scenario.invoke({ overwriteAllowed: true });
        assert.equal(outcome.result.status, "blocked");
        assert.match(
          outcome.result.message,
          settingsMatch
            ? /Required-check enforcement and Actions event policy remain/
            : /Required-check enforcement and Actions event policy and squash merge settings remain/,
        );
        if (kind === "branch")
          assert.match(
            outcome.result.message,
            /Confirmed partial effects: required PR metadata/,
          );
        else assert.match(outcome.result.message, /No changes were confirmed/);
        assert.deepEqual(scenario.readState().policies, []);
      });
});

test("keeps the private invalid-ruleset-response message unchanged", (t) => {
  const scenario = setup(t, {
    state: { private: true, nextRulesetId: "invalid" },
  });
  const outcome = scenario.invoke({ overwriteAllowed: true });
  assert.equal(outcome.result.status, "blocked");
  assert.equal(
    outcome.result.message,
    "GitHub PR integration setup is incomplete for acme/widgets; the required-check ruleset mutation returned an invalid response. No changes were confirmed. Inspect remote state and retry.",
  );
  assert.ok(
    scenario
      .readState()
      .requests.every((request) => !request.includes("/actions/policies")),
  );
});

test("leaves policy creation pending when another setting requires confirmation", (t) => {
  const scenario = setup(t, {
    state: {
      policies: [],
      settings: { ...matchingSettings, allow_merge_commit: true },
    },
  });
  assert.equal(scenario.invoke().result.status, "confirmation-required");
  assert.equal(scenario.readState().mutations ?? 0, 0);
  assert.deepEqual(scenario.readState().policies, []);
});

test("creates required-check enforcement, configures squash defaults, and is unchanged on repeat", (t) => {
  const scenario = setup(t);
  const before = snapshot(scenario.project.root);
  const first = scenario.invoke({ overwriteAllowed: true });

  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.result.status, "changed");
  assert.match(first.result.message, /created required-check ruleset/);
  assert.match(first.result.message, /updated squash merge settings/);
  const state = scenario.readState();
  assert.deepEqual(state.settings, {
    ...matchingSettings,
    delete_branch_on_merge: true,
  });
  assert.deepEqual(state.rulesets, [canonicalRuleset({ id: 100 })]);
  assertProjectUnchanged(before, scenario);

  const repeat = scenario.invoke({ overwriteAllowed: true });
  assert.equal(repeat.status, 0, repeat.stderr);
  assert.equal(repeat.result.status, "unchanged");
  assert.equal(scenario.readState().mutations, 2);
  assertProjectUnchanged(before, scenario);
});

test("uses rulesets when classic protection is present but required checks are disabled", async (t) => {
  const protectionWithoutChecks = {
    url: "https://api.github.com/repos/acme/widgets/branches/main/protection",
    enforce_admins: { enabled: true },
    required_pull_request_reviews: { required_approving_review_count: 2 },
    allow_force_pushes: { enabled: false },
  };

  await t.test(
    "creates fallback enforcement and preserves classic policy",
    (st) => {
      const scenario = setup(st, {
        state: { branchProtection: protectionWithoutChecks },
      });
      const outcome = scenario.invoke({ overwriteAllowed: true });
      assert.equal(outcome.status, 0, outcome.stderr);
      assert.equal(outcome.result.status, "changed");
      assert.match(outcome.result.message, /created required-check ruleset/);
      assert.deepEqual(
        scenario.readState().branchProtection,
        protectionWithoutChecks,
      );
      assert.deepEqual(scenario.readState().rulesets, [
        canonicalRuleset({ id: 100 }),
      ]);
    },
  );

  await t.test(
    "accepts active applicable ruleset enforcement as unchanged",
    (st) => {
      const scenario = setup(st, {
        state: {
          settings: matchingSettings,
          branchProtection: protectionWithoutChecks,
          rulesets: [canonicalRuleset()],
        },
      });
      const outcome = scenario.invoke({ overwriteAllowed: true });
      assert.equal(outcome.status, 0, outcome.stderr);
      assert.equal(outcome.result.status, "unchanged");
      assert.equal(scenario.readState().mutations ?? 0, 0);
      assert.deepEqual(
        scenario.readState().branchProtection,
        protectionWithoutChecks,
      );
    },
  );
});

test("returns unchanged when branch protection and merge settings already match", (t) => {
  const unrelatedRuleset = {
    id: 7,
    name: "Require reviews",
    target: "branch",
    enforcement: "active",
    bypass_actors: [],
    conditions: { ref_name: { include: ["refs/heads/release"], exclude: [] } },
    rules: [
      {
        type: "pull_request",
        parameters: { required_approving_review_count: 2 },
      },
    ],
  };
  const scenario = setup(t, {
    state: {
      settings: { ...matchingSettings, web_commit_signoff_required: true },
      branchProtection: classicProtection({
        strict: true,
        contexts: ["build", checkName],
        checks: [{ context: "build", app_id: 123 }],
      }),
      rulesets: [unrelatedRuleset],
    },
  });

  const outcome = scenario.invoke({ overwriteAllowed: true });
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.deepEqual(outcome.result, {
    format: "repo-standards/result/v2",
    status: "unchanged",
    message:
      "GitHub PR integration already matches the canonical configuration for acme/widgets.",
  });
  assert.equal(scenario.readState().mutations ?? 0, 0);
  assert.deepEqual(scenario.readState().rulesets, [unrelatedRuleset]);
});

test("adds PR metadata to classic branch checks while preserving checks, rulesets, and settings", (t) => {
  const unrelatedRuleset = canonicalRuleset({
    id: 8,
    name: "Adopter security checks",
  });
  const scenario = setup(t, {
    state: {
      settings: { ...matchingSettings, allow_auto_merge: true },
      branchProtection: classicProtection({
        strict: true,
        contexts: ["build"],
        checks: [{ context: "security", app_id: 456 }],
      }),
      rulesets: [unrelatedRuleset],
    },
  });

  const outcome = scenario.invoke({ overwriteAllowed: true });
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.equal(outcome.result.status, "changed");
  assert.match(
    outcome.result.message,
    /required PR metadata through main branch protection/,
  );
  const state = scenario.readState();
  assert.deepEqual(state.branchProtection.required_status_checks, {
    strict: true,
    contexts: ["build", checkName],
    checks: [{ context: "security", app_id: 456 }],
  });
  assert.deepEqual(state.rulesets, [unrelatedRuleset]);
  assert.equal(state.settings.allow_auto_merge, true);
});

test("accepts GitHub classic status-check responses that omit the optional checks list", (t) => {
  const scenario = setup(t, {
    state: {
      settings: matchingSettings,
      branchProtection: classicProtection({
        strict: false,
        contexts: ["build"],
      }),
    },
  });

  const outcome = scenario.invoke({ overwriteAllowed: true });
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.equal(outcome.result.status, "changed");
  assert.deepEqual(
    scenario.readState().branchProtection.required_status_checks,
    {
      strict: true,
      contexts: ["build", checkName],
    },
  );
});

test("reconciles the dedicated ruleset and conflicting merge settings without removing adopter policy", (t) => {
  const managed = canonicalRuleset({
    enforcement: "evaluate",
    bypass_actors: [
      { actor_id: 5, actor_type: "Team", bypass_mode: "pull_request" },
    ],
    conditions: {
      ref_name: {
        include: ["refs/heads/release"],
        exclude: ["~DEFAULT_BRANCH", "refs/heads/legacy"],
      },
    },
    rules: [
      {
        type: "required_status_checks",
        parameters: {
          strict_required_status_checks_policy: true,
          do_not_enforce_on_create: true,
          required_status_checks: [
            { context: "adopter test", integration_id: 22 },
          ],
        },
      },
      { type: "non_fast_forward" },
    ],
  });
  const unrelated = canonicalRuleset({ id: 51, name: "Release policy" });
  const scenario = setup(t, {
    state: {
      rulesets: [managed, unrelated],
      settings: {
        allow_squash_merge: true,
        allow_merge_commit: false,
        allow_rebase_merge: true,
        squash_merge_commit_title: "COMMIT_OR_PR_TITLE",
        squash_merge_commit_message: "COMMIT_MESSAGES",
        delete_branch_on_merge: false,
      },
    },
  });

  const outcome = scenario.invoke({ overwriteAllowed: true });
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.equal(outcome.result.status, "changed");
  const state = scenario.readState();
  assert.deepEqual(
    state.rulesets[0],
    canonicalRuleset({
      enforcement: "active",
      bypass_actors: managed.bypass_actors,
      conditions: {
        ref_name: {
          include: ["refs/heads/release", "~DEFAULT_BRANCH"],
          exclude: ["refs/heads/legacy"],
        },
      },
      rules: [
        {
          type: "required_status_checks",
          parameters: {
            strict_required_status_checks_policy: true,
            do_not_enforce_on_create: true,
            required_status_checks: [
              { context: "adopter test", integration_id: 22 },
              { context: checkName },
            ],
          },
        },
        { type: "non_fast_forward" },
      ],
    }),
  );
  assert.deepEqual(state.rulesets[1], unrelated);
  assert.deepEqual(state.settings, {
    ...matchingSettings,
    delete_branch_on_merge: false,
  });
});

test("removes a concrete default-branch exclusion from the dedicated ruleset", (t) => {
  const managed = canonicalRuleset({
    conditions: {
      ref_name: {
        include: ["~DEFAULT_BRANCH"],
        exclude: ["refs/heads/main", "refs/heads/legacy"],
      },
    },
  });
  const scenario = setup(t, {
    state: {
      settings: matchingSettings,
      rulesets: [managed],
    },
  });

  const outcome = scenario.invoke({ overwriteAllowed: true });
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.equal(outcome.result.status, "changed");
  assert.deepEqual(
    scenario.readState().rulesets[0].conditions.ref_name.exclude,
    ["refs/heads/legacy"],
  );
});

test("removes a matching glob exclusion while preserving unrelated glob policy", (t) => {
  const managed = canonicalRuleset({
    conditions: {
      ref_name: {
        include: ["~DEFAULT_BRANCH"],
        exclude: ["refs/heads/*", "refs/heads/release/*"],
      },
    },
  });
  const scenario = setup(t, {
    state: { settings: matchingSettings, rulesets: [managed] },
  });

  const outcome = scenario.invoke({ overwriteAllowed: true });
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.equal(outcome.result.status, "changed");
  assert.deepEqual(
    scenario.readState().rulesets[0].conditions.ref_name.exclude,
    ["refs/heads/release/*"],
  );
});

test("accepts a direct default-branch include with an unrelated glob as unchanged", (t) => {
  const managed = canonicalRuleset({
    conditions: {
      ref_name: {
        include: ["refs/heads/main"],
        exclude: ["refs/heads/release/*"],
      },
    },
  });
  const scenario = setup(t, {
    state: { settings: matchingSettings, rulesets: [managed] },
  });

  const outcome = scenario.invoke({ overwriteAllowed: true });
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.equal(outcome.result.status, "unchanged");
  assert.equal(scenario.readState().mutations ?? 0, 0);
});

test("blocks when unsupported pattern syntax makes default-branch applicability ambiguous", (t) => {
  const managed = canonicalRuleset({
    conditions: {
      ref_name: {
        include: ["~DEFAULT_BRANCH"],
        exclude: ["refs/heads/[mr]ain"],
      },
    },
  });
  const scenario = setup(t, { state: { rulesets: [managed] } });

  const outcome = scenario.invoke({ overwriteAllowed: true });
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.equal(outcome.result.status, "blocked");
  assert.match(
    outcome.result.message,
    /applicability cannot be established safely/,
  );
  assert.equal(scenario.readState().mutations ?? 0, 0);
});

test("blocks without admin access or when rules cannot be inspected", async (t) => {
  await t.test("non-admin access", (st) => {
    const scenario = setup(st, {
      state: {
        permissions: {
          admin: false,
          maintain: true,
          push: true,
          triage: true,
          pull: true,
        },
      },
    });
    const outcome = scenario.invoke({ overwriteAllowed: true });
    assert.equal(outcome.result.status, "blocked");
    assert.match(outcome.result.message, /admin access/);
    assert.equal(scenario.readState().mutations ?? 0, 0);
  });
  await t.test("ruleset inspection failure", (st) => {
    const scenario = setup(st, { state: { failRulesetInspection: true } });
    const outcome = scenario.invoke({ overwriteAllowed: true });
    assert.equal(outcome.result.status, "blocked");
    assert.match(
      outcome.result.message,
      /could not inspect repository rulesets/,
    );
    assert.equal(scenario.readState().mutations ?? 0, 0);
  });
  await t.test("ambiguous branch-protection 404", (st) => {
    const scenario = setup(st, { state: { failBranchInspection: true } });
    const outcome = scenario.invoke({ overwriteAllowed: true });
    assert.equal(outcome.result.status, "blocked");
    assert.match(outcome.result.message, /could not inspect required checks/);
    assert.equal(scenario.readState().mutations ?? 0, 0);
  });
});

const planLimit =
  "Upgrade to GitHub Pro or make this repository public to enable this feature.";
const unavailableRequirement = new RegExp(
  [
    "matches what GitHub offers this repository: squash-only integration, PR-title subjects, and PR-body messages\\.",
    "Requiring `PR metadata` is unavailable because GitHub offers neither branch protection nor rulesets for this private repository on its current plan\\.",
    "Upgrade the plan or make the repository public; the next adoption or update then requires the check\\.",
  ].join(" "),
);

test("applies only merge settings when the plan offers neither branch protection nor rulesets", (t) => {
  const scenario = setup(t, {
    state: {
      private: true,
      forbidden: { protection: planLimit, rulesets: planLimit },
    },
  });
  const first = scenario.invoke({ overwriteAllowed: true });
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.result.status, "changed");
  assert.match(first.result.message, /updated squash merge settings/);
  assert.match(first.result.message, unavailableRequirement);
  assert.doesNotMatch(first.result.message, /canonical configuration/);
  const state = scenario.readState();
  assert.deepEqual(state.mutationLog, ["update squash settings"]);
  assert.deepEqual(state.settings, {
    ...matchingSettings,
    delete_branch_on_merge: true,
  });
  assert.deepEqual(state.rulesets, []);
  assert.equal(state.branchProtection, null);
  assert.equal(state.branchReads, 1, "enforcement readback is skipped");

  const repeat = scenario.invoke({ overwriteAllowed: true });
  assert.equal(repeat.status, 0, repeat.stderr);
  assert.equal(repeat.result.status, "unchanged");
  assert.match(repeat.result.message, unavailableRequirement);
  assert.equal(scenario.readState().mutations, 1);
  assert.equal(scenario.readState().branchReads, 2);
});

test("is unchanged when the plan offers no enforcement and merge settings already match", (t) => {
  const scenario = setup(t, {
    state: {
      private: true,
      settings: matchingSettings,
      forbidden: { protection: planLimit, rulesets: planLimit },
    },
  });
  for (const run of [
    scenario.invoke({ overwriteAllowed: true }),
    scenario.invoke({ overwriteAllowed: true }),
  ]) {
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.result.status, "unchanged");
    assert.match(
      run.result.message,
      /^GitHub PR integration for acme\/widgets matches what GitHub offers/,
    );
    assert.match(run.result.message, unavailableRequirement);
  }
  assert.equal(scenario.readState().mutations ?? 0, 0);
});

test("first private adoption names owner delivery until the default workflow exists", (t) => {
  const scenario = setup(t, {
    state: {
      private: true,
      workflow: "absent",
      forbidden: { protection: planLimit, rulesets: planLimit },
    },
  });
  const before = snapshot(scenario.project.root);
  for (const status of ["changed", "unchanged"]) {
    const run = scenario.invoke({ overwriteAllowed: true });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.result.status, status);
    assert.match(run.result.message, unavailableRequirement);
    assert.match(run.result.message, /default branch `main`.*does not carry/);
    assert.match(run.result.message, /Merge this adoption through the owner/);
    assert.match(run.result.message, /unattended merging stops/);
    assert.doesNotMatch(run.result.message, /babysit verifies/);
  }
  assert.deepEqual(scenario.readState().mutationLog, [
    "update squash settings",
  ]);
  assertProjectUnchanged(before, scenario);

  scenario.updateState({ workflow: "present" });
  const next = scenario.invoke({ overwriteAllowed: true });
  assert.equal(next.result.status, "unchanged");
  assert.match(next.result.message, unavailableRequirement);
  assert.match(next.result.message, /babysit verifies current-head validation/);
  assert.doesNotMatch(
    next.result.message,
    /Merge this adoption through the owner/,
  );
  assertProjectUnchanged(before, scenario);
});

test("private plan limits do not conceal an unreadable default workflow", (t) => {
  const scenario = setup(t, {
    state: {
      private: true,
      workflow: "failed",
      forbidden: { protection: planLimit, rulesets: planLimit },
    },
  });
  const run = scenario.invoke({ overwriteAllowed: true });
  assert.equal(run.result.status, "blocked");
  assert.match(run.result.message, /could not read.*pr-metadata.yml.*main/);
  assert.equal(scenario.readState().mutations ?? 0, 0);
});

test("blocks with GitHub's reason unless both reads hit the plan limit on a private repository", async (t) => {
  for (const { name, state, message } of [
    {
      name: "only branch protection is plan-limited",
      state: { private: true, forbidden: { protection: planLimit } },
      message:
        /could not inspect required checks on main \(Upgrade to GitHub Pro .* \(HTTP 403\)\)/,
    },
    {
      name: "only rulesets are plan-limited",
      state: { private: true, forbidden: { rulesets: planLimit } },
      message:
        /could not inspect repository rulesets for acme\/widgets \(Upgrade to GitHub Pro .* \(HTTP 403\)\)/,
    },
    {
      name: "a public repository",
      state: { forbidden: { protection: planLimit, rulesets: planLimit } },
      message:
        /could not inspect required checks on main \(.*Upgrade to GitHub Pro/,
    },
    {
      name: "another 403",
      state: {
        private: true,
        forbidden: {
          protection: "Resource not accessible by integration",
          rulesets: "Resource not accessible by integration",
        },
      },
      message:
        /could not inspect required checks on main \(Resource not accessible by integration \(HTTP 403\)\)/,
    },
    {
      name: "a reworded plan limit",
      state: {
        private: true,
        forbidden: {
          protection: "This feature requires a paid plan.",
          rulesets: "This feature requires a paid plan.",
        },
      },
      message: /This feature requires a paid plan/,
    },
  ])
    await t.test(name, (st) => {
      const scenario = setup(st, { state });
      const outcome = scenario.invoke({ overwriteAllowed: true });
      assert.equal(outcome.status, 0, outcome.stderr);
      assert.equal(outcome.result.status, "blocked");
      assert.match(outcome.result.message, message);
      assert.equal(scenario.readState().mutations ?? 0, 0);
    });
});

test("trusts GitHub's answer when its next reads still return the old merge settings", async (t) => {
  const cases = {
    "with enforcement": {},
    "where the plan offers none": {
      private: true,
      forbidden: { protection: planLimit, rulesets: planLimit },
    },
  };
  for (const [name, state] of Object.entries(cases))
    await t.test(name, (st) => {
      const scenario = setup(st, { state: { ...state, lateSettings: true } });
      const outcome = scenario.invoke({ overwriteAllowed: true });
      assert.equal(outcome.result.status, "changed", outcome.result.message);
    });
});

test("names Organisation plans in the recognised plan limit", (t) => {
  const teamLimit =
    "Upgrade to GitHub Team or make this repository public to enable this feature.";
  const scenario = setup(t, {
    state: {
      private: true,
      settings: matchingSettings,
      forbidden: { protection: teamLimit, rulesets: teamLimit },
    },
  });
  const outcome = scenario.invoke({ overwriteAllowed: true });
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.equal(outcome.result.status, "unchanged");
  assert.match(outcome.result.message, unavailableRequirement);
});

test("reports partial effects and retries only the missing squash change", (t) => {
  const scenario = setup(t, { state: { failAtMutation: 2 } });
  const first = scenario.invoke({ overwriteAllowed: true });
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.result.status, "blocked");
  assert.match(
    first.result.message,
    /Confirmed partial effects: created required-check ruleset/,
  );
  assert.match(first.result.message, /squash merge settings remain/i);
  assert.equal(scenario.readState().rulesets.length, 1);

  const retry = scenario.invoke({ overwriteAllowed: true });
  assert.equal(retry.status, 0, retry.stderr);
  assert.equal(retry.result.status, "changed");
  assert.match(retry.result.message, /updated squash merge settings/);
  assert.deepEqual(scenario.readState().mutationLog, [
    "create required-check ruleset",
    "update squash settings",
  ]);

  const repeat = scenario.invoke({ overwriteAllowed: true });
  assert.equal(repeat.result.status, "unchanged");
  assert.equal(scenario.readState().mutations, 2);
});

test("recovers after interruption by applying only the remaining change", (t) => {
  const scenario = setup(t, { state: { interruptAtMutation: 2 } });
  const interrupted = scenario.invoke({ overwriteAllowed: true });
  assert.equal(interrupted.status, null);
  assert.equal(interrupted.signal, "SIGKILL");
  assert.equal(scenario.readState().rulesets.length, 1);

  const retry = scenario.invoke({ overwriteAllowed: true });
  assert.equal(retry.status, 0, retry.stderr);
  assert.equal(retry.result.status, "changed");
  assert.deepEqual(scenario.readState().mutationLog, [
    "create required-check ruleset",
    "update squash settings",
  ]);
});

test("blocks when final readback disagrees and reports applied effects", async (t) => {
  for (const mismatch of [
    "settings",
    "branch",
    "ruleset",
    "branch inspection",
    "settings without enforcement",
  ]) {
    await t.test(mismatch, (st) => {
      const state =
        mismatch === "settings without enforcement"
          ? {
              private: true,
              forbidden: { protection: planLimit, rulesets: planLimit },
              readbackMismatch: "settings",
            }
          : mismatch === "branch"
            ? {
                settings: matchingSettings,
                branchProtection: classicProtection({
                  strict: true,
                  contexts: ["build"],
                  checks: [],
                }),
                readbackMismatch: mismatch,
              }
            : mismatch === "branch inspection"
              ? { failBranchReadback: true }
              : { readbackMismatch: mismatch };
      const scenario = setup(st, { state });
      const outcome = scenario.invoke({ overwriteAllowed: true });
      assert.equal(outcome.status, 0, outcome.stderr);
      assert.equal(outcome.result.status, "blocked");
      assert.match(outcome.result.message, /GitHub did not confirm/);
      assert.match(outcome.result.message, /Applied changes:/);
      if (mismatch === "branch inspection") {
        assert.match(
          outcome.result.message,
          /branch protection readback \(Not Found \(HTTP 404\)\)/,
        );
      }
    });
  }
});

const workflowRead =
  "GET repos/acme/widgets/contents/.github/workflows/pr-metadata.yml?ref=main";
const deferredRequirement = new RegExp(
  [
    "GitHub PR integration for acme/widgets applies squash-only integration, PR-title subjects, and PR-body messages\\.",
    "Requiring `PR metadata` is deferred because the default branch `main` does not carry the PR metadata validation workflow yet, so GitHub cannot report the check\\.",
    "Merge this adoption through the owner; the next adoption or update then requires the check\\.",
    "Strict freshness is unconfirmed; unattended merging stops until GitHub enforcement is confirmed\\.",
  ].join(" "),
);

// The requests other than reads that a run made.
function writes(state) {
  return state.requests.filter((request) => !request.startsWith("GET "));
}

test("defers requiring PR metadata while the default branch lacks the workflow", (t) => {
  const scenario = setup(t, { state: { workflow: "absent" } });
  const first = scenario.invoke({ overwriteAllowed: true });
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.result.status, "changed");
  assert.match(first.result.message, /updated squash merge settings/);
  assert.match(first.result.message, deferredRequirement);
  assert.doesNotMatch(first.result.message, /canonical configuration/);
  const state = scenario.readState();
  assert.ok(state.requests.includes(workflowRead));
  assert.deepEqual(state.mutationLog, ["update squash settings"]);
  assert.deepEqual(state.settings, {
    ...matchingSettings,
    delete_branch_on_merge: true,
  });
  assert.deepEqual(state.rulesets, []);
  assert.equal(state.branchProtection, null);

  const repeat = scenario.invoke({ overwriteAllowed: true });
  assert.equal(repeat.status, 0, repeat.stderr);
  assert.equal(repeat.result.status, "unchanged");
  assert.match(
    repeat.result.message,
    new RegExp(`^${deferredRequirement.source}$`),
  );
  assert.equal(scenario.readState().mutations, 1);
});

test("leaves existing protection and rulesets untouched while the requirement is deferred", async (t) => {
  for (const { name, state } of [
    {
      name: "classic required checks without PR metadata",
      state: {
        branchProtection: classicProtection({
          strict: true,
          contexts: ["build"],
          checks: [{ context: "security", app_id: 456 }],
        }),
      },
    },
    {
      name: "an inactive managed ruleset",
      state: {
        rulesets: [
          canonicalRuleset({
            enforcement: "disabled",
            rules: [{ type: "non_fast_forward" }],
          }),
        ],
      },
    },
    {
      name: "ambiguous managed rulesets",
      state: {
        rulesets: [
          canonicalRuleset(),
          canonicalRuleset({ id: 51, name: rulesetName.toUpperCase() }),
        ],
      },
    },
  ])
    await t.test(name, (st) => {
      const scenario = setup(st, {
        state: { ...state, settings: matchingSettings, workflow: "absent" },
      });
      const outcome = scenario.invoke({ overwriteAllowed: true });
      assert.equal(outcome.status, 0, outcome.stderr);
      assert.equal(outcome.result.status, "unchanged");
      assert.match(outcome.result.message, deferredRequirement);
      const after = scenario.readState();
      assert.deepEqual(writes(after), []);
      assert.deepEqual(after.branchProtection, state.branchProtection ?? null);
      assert.deepEqual(after.rulesets, state.rulesets ?? []);
      assert.equal(after.branchReads, 1, "enforcement readback is skipped");
    });
});

test("blocks with GitHub's reason when the workflow read fails", (t) => {
  const scenario = setup(t, { state: { workflow: "failed" } });
  const outcome = scenario.invoke({ overwriteAllowed: true });
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.equal(outcome.result.status, "blocked");
  assert.match(
    outcome.result.message,
    /could not read \.github\/workflows\/pr-metadata\.yml on main \(Server Error \(HTTP 500\)\)/,
  );
  assert.deepEqual(writes(scenario.readState()), []);
});

test("requires PR metadata on the run after the workflow reaches the default branch", async (t) => {
  await t.test("creates the ruleset", (st) => {
    const scenario = setup(st, { state: { workflow: "absent" } });
    assert.equal(
      scenario.invoke({ overwriteAllowed: true }).result.status,
      "changed",
    );
    scenario.updateState({ workflow: "present" });

    const next = scenario.invoke({ overwriteAllowed: true });
    assert.equal(next.status, 0, next.stderr);
    assert.equal(next.result.status, "changed");
    assert.match(next.result.message, /created required-check ruleset/);
    const state = scenario.readState();
    assert.deepEqual(state.mutationLog, [
      "update squash settings",
      "create required-check ruleset",
    ]);
    assert.deepEqual(state.rulesets, [canonicalRuleset({ id: 100 })]);
  });

  await t.test("reconciles an inactive managed ruleset", (st) => {
    const scenario = setup(st, {
      state: {
        settings: matchingSettings,
        rulesets: [canonicalRuleset({ enforcement: "disabled" })],
        workflow: "absent",
      },
    });
    assert.equal(
      scenario.invoke({ overwriteAllowed: true }).result.status,
      "unchanged",
    );
    scenario.updateState({ workflow: "present" });

    const next = scenario.invoke({ overwriteAllowed: true });
    assert.equal(next.status, 0, next.stderr);
    assert.equal(next.result.status, "changed");
    assert.match(next.result.message, /updated required-check ruleset/);
    assert.deepEqual(scenario.readState().rulesets, [canonicalRuleset()]);
  });
});

test("creates missing merge settings and enforcement without confirmation", (t) => {
  const scenario = setup(t, { state: { settings: {} } });
  const outcome = scenario.invoke();
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.equal(outcome.result.status, "changed");
  assert.deepEqual(scenario.readState().settings, matchingSettings);
  assert.deepEqual(scenario.readState().rulesets, [
    canonicalRuleset({ id: 100 }),
  ]);
});

test("asks before changing existing settings with no remote or project mutation", async (t) => {
  const cases = [
    {
      name: "merge settings before creating missing enforcement",
      state: {
        settings: { ...matchingSettings, allow_merge_commit: true },
      },
      values: ["allow_merge_commit", "true", "false"],
    },
    {
      name: "classic protection before creating missing merge settings",
      state: {
        settings: {},
        branchProtection: classicProtection({
          strict: true,
          contexts: ["build"],
        }),
      },
      values: ["main", "contexts", "build", "PR metadata"],
    },
    {
      name: "managed ruleset enforcement",
      state: {
        settings: matchingSettings,
        rulesets: [canonicalRuleset({ enforcement: "disabled" })],
      },
      values: [rulesetName, "enforcement", "disabled", "active"],
    },
    {
      name: "managed ruleset rules",
      state: {
        settings: matchingSettings,
        rulesets: [canonicalRuleset({ rules: [{ type: "non_fast_forward" }] })],
      },
      values: [
        rulesetName,
        "rules",
        "non_fast_forward",
        "required_status_checks",
        "PR metadata",
      ],
    },
    {
      name: "managed ruleset exclusion removal",
      state: {
        settings: matchingSettings,
        rulesets: [
          canonicalRuleset({
            conditions: {
              ref_name: {
                include: ["~DEFAULT_BRANCH"],
                exclude: ["refs/heads/main"],
              },
            },
          }),
        ],
      },
      values: [rulesetName, "conditions", "refs/heads/main", '"exclude":[]'],
    },
    {
      name: "deferred enforcement",
      state: {
        workflow: "absent",
        settings: {
          ...matchingSettings,
          squash_merge_commit_title: "COMMIT_OR_PR_TITLE",
        },
      },
      values: ["squash_merge_commit_title", "COMMIT_OR_PR_TITLE", "PR_TITLE"],
    },
    {
      name: "plan limited enforcement",
      state: {
        private: true,
        forbidden: { protection: planLimit, rulesets: planLimit },
        settings: { ...matchingSettings, allow_rebase_merge: true },
      },
      values: ["allow_rebase_merge", "true", "false"],
    },
  ];
  for (const { name, state, values } of cases)
    await t.test(name, (st) => {
      const scenario = setup(st, { state });
      const before = snapshot(scenario.project.root);
      const remoteBefore = scenario.readState();
      const outcome = scenario.invoke();
      assert.equal(outcome.status, 0, outcome.stderr);
      assert.equal(outcome.result.status, "confirmation-required");
      for (const value of values)
        assert.ok(outcome.result.message.includes(value), value);
      const after = scenario.readState();
      assert.deepEqual(writes(after), []);
      for (const key of ["settings", "branchProtection", "rulesets"])
        assert.deepEqual(after[key], remoteBefore[key]);
      assertProjectUnchanged(before, scenario);
      const confirmed = scenario.invoke({ overwriteAllowed: true });
      assert.equal(confirmed.status, 0, confirmed.stderr);
      assert.equal(confirmed.result.status, "changed");
      assert.equal(scenario.invoke().result.status, "unchanged");
    });
});

const stockSettings = {
  allow_squash_merge: true,
  allow_merge_commit: true,
  allow_rebase_merge: true,
  squash_merge_commit_title: "COMMIT_OR_PR_TITLE",
  squash_merge_commit_message: "COMMIT_MESSAGES",
};

const enforcementPaths = [
  { name: "full", state: {}, mutations: ["create required-check ruleset"] },
  { name: "deferred", state: { workflow: "absent" }, mutations: [] },
  {
    name: "plan limited",
    state: {
      private: true,
      forbidden: { protection: planLimit, rulesets: planLimit },
    },
    mutations: [],
  },
];

test("applies stock merge settings without confirmation on every path", async (t) => {
  for (const { name, state, mutations } of enforcementPaths)
    await t.test(name, (st) => {
      const scenario = setup(st, {
        state: { ...state, settings: stockSettings },
      });
      const before = snapshot(scenario.project.root);
      const outcome = scenario.invoke({ overwriteAllowed: false });
      assert.equal(outcome.status, 0, outcome.stderr);
      assert.equal(outcome.result.status, "changed");
      assert.match(outcome.result.message, /GitHub's stock values/);
      const after = scenario.readState();
      assert.deepEqual(after.settings, matchingSettings);
      assert.deepEqual(after.mutationLog, [
        ...mutations,
        "update squash settings",
      ]);
      assert.equal(after.rulesets.length, mutations.length);
      assertProjectUnchanged(before, scenario);

      const repeat = scenario.invoke({ overwriteAllowed: false });
      assert.equal(repeat.result.status, "unchanged");
      assert.doesNotMatch(repeat.result.message, /stock values/);
    });
});

test("asks about every present differing field unless all five are stock", async (t) => {
  const chosen = {
    allow_squash_merge: false,
    allow_merge_commit: false,
    allow_rebase_merge: false,
    squash_merge_commit_title: "PR_TITLE",
    squash_merge_commit_message: "BLANK",
  };
  for (const { name, state } of enforcementPaths)
    for (const [setting, value] of Object.entries(chosen))
      await t.test(`${name}: ${setting}`, (st) => {
        const settings = { ...stockSettings, [setting]: value };
        const scenario = setup(st, { state: { ...state, settings } });
        const outcome = scenario.invoke({ overwriteAllowed: false });
        assert.equal(outcome.status, 0, outcome.stderr);
        assert.equal(outcome.result.status, "confirmation-required");
        for (const [field, current] of Object.entries(settings)) {
          const line = `repository.${field} is ${JSON.stringify(current)}; the standard sets ${JSON.stringify(matchingSettings[field])}`;
          assert.equal(
            outcome.result.message.includes(line),
            current !== matchingSettings[field],
            line,
          );
        }
        assert.deepEqual(writes(scenario.readState()), []);
        assert.deepEqual(scenario.readState().settings, settings);
      });
});

test("falls back to asking when a compared merge setting is absent", async (t) => {
  for (const setting of Object.keys(stockSettings))
    await t.test(setting, (st) => {
      const { [setting]: _omitted, ...settings } = stockSettings;
      const scenario = setup(st, { state: { settings } });
      const outcome = scenario.invoke({ overwriteAllowed: false });
      assert.equal(outcome.result.status, "confirmation-required");
      assert.ok(!outcome.result.message.includes(`repository.${setting} `));
      assert.deepEqual(writes(scenario.readState()), []);
    });
});

test("asks only about required checks while stock merge settings wait", async (t) => {
  for (const { name, state, values } of [
    {
      name: "classic contexts",
      state: {
        branchProtection: classicProtection({
          strict: true,
          contexts: ["build"],
        }),
      },
      values: ["main", "contexts", "build", "PR metadata"],
    },
    {
      name: "managed ruleset",
      state: { rulesets: [canonicalRuleset({ enforcement: "disabled" })] },
      values: [rulesetName, "enforcement", "disabled", "active"],
    },
  ])
    await t.test(name, (st) => {
      const scenario = setup(st, {
        state: { ...state, settings: stockSettings },
      });
      const outcome = scenario.invoke({ overwriteAllowed: false });
      assert.equal(outcome.result.status, "confirmation-required");
      for (const value of values)
        assert.ok(outcome.result.message.includes(value), value);
      assert.ok(!outcome.result.message.includes("repository."));
      assert.deepEqual(writes(scenario.readState()), []);
      assert.deepEqual(scenario.readState().settings, stockSettings);

      const confirmed = scenario.invoke({ overwriteAllowed: true });
      assert.equal(confirmed.result.status, "changed");
      assert.deepEqual(scenario.readState().settings, matchingSettings);
      assert.equal(scenario.invoke().result.status, "unchanged");
    });
});

test("creates missing enforcement alongside matching existing merge settings without confirmation", (t) => {
  const protection = classicProtection(null);
  const scenario = setup(t, {
    state: { settings: matchingSettings, branchProtection: protection },
  });
  const outcome = scenario.invoke();
  assert.equal(outcome.result.status, "changed");
  assert.deepEqual(scenario.readState().branchProtection, protection);
  assert.deepEqual(scenario.readState().rulesets, [
    canonicalRuleset({ id: 100 }),
  ]);
});

test("reads every ruleset page and detail before reconciling the managed ruleset", (t) => {
  const unrelated = [
    canonicalRuleset({ id: 1, name: "Other policy" }),
    canonicalRuleset({ id: 2, name: "More policy" }),
  ];
  const scenario = setup(t, {
    state: {
      settings: matchingSettings,
      rulesets: [...unrelated, canonicalRuleset({ enforcement: "evaluate" })],
      pageSize: 1,
    },
  });
  const confirmation = scenario.invoke();
  assert.equal(confirmation.status, 0, confirmation.stderr);
  assert.equal(confirmation.result.status, "confirmation-required");
  assert.equal(scenario.readState().mutations ?? 0, 0);
  const changed = scenario.invoke(
    { overwriteAllowed: true },
    { GH_HOST: "enterprise.example" },
  );
  assert.equal(changed.status, 0, changed.stderr);
  assert.equal(changed.result.status, "changed");
  assert.deepEqual(scenario.readState().rulesets, [
    ...unrelated,
    canonicalRuleset(),
  ]);
  assert.deepEqual(scenario.readState().mutationLog, [
    "update required-check ruleset",
  ]);
  assert.equal(scenario.invoke().result.status, "unchanged");
  assert.deepEqual([...new Set(scenario.readState().apiHosts)], ["github.com"]);
  for (const id of [1, 2, 50])
    assert.ok(
      scenario
        .readState()
        .requests.includes(`GET repos/acme/widgets/rulesets/${id}`),
    );
});

test("requires confirmation to enable freshness in otherwise matching enforcement", async (t) => {
  for (const kind of ["classic", "ruleset"])
    await t.test(kind, (st) => {
      const managed = canonicalRuleset();
      managed.rules[0].parameters.strict_required_status_checks_policy = false;
      const protection = classicProtection({
        strict: false,
        contexts: [checkName, "build"],
        checks: [{ context: "security", app_id: 42 }],
      });
      const scenario = setup(st, {
        state: {
          settings: matchingSettings,
          ...(kind === "classic"
            ? { branchProtection: protection }
            : { rulesets: [managed] }),
        },
      });
      const before = scenario.readState();
      const pending = scenario.invoke({ overwriteAllowed: false });
      assert.equal(
        pending.result.status,
        "confirmation-required",
        pending.result.message,
      );
      assert.match(pending.result.message, /strict/);
      assert.equal(scenario.readState().mutations ?? 0, 0);
      const applied = scenario.invoke({ overwriteAllowed: true });
      assert.equal(applied.result.status, "changed", applied.result.message);
      const after = scenario.readState();
      if (kind === "classic") {
        assert.deepEqual(after.branchProtection, {
          ...protection,
          required_status_checks: {
            ...protection.required_status_checks,
            strict: true,
          },
        });
      } else {
        assert.deepEqual(after.rulesets, [canonicalRuleset()]);
      }
      assert.deepEqual(after.settings, before.settings);
      assert.equal(
        scenario.invoke({ overwriteAllowed: false }).result.status,
        "unchanged",
      );
    });
});

test("blocks when final readback loses strict freshness", async (t) => {
  for (const kind of ["branch", "ruleset"])
    await t.test(kind, (st) => {
      const scenario = setup(st, {
        state: {
          settings: matchingSettings,
          ...(kind === "branch"
            ? {
                branchProtection: classicProtection({
                  strict: false,
                  contexts: [checkName],
                }),
              }
            : {}),
          readbackMismatch: `${kind} freshness`,
        },
      });
      const outcome = scenario.invoke({ overwriteAllowed: true });
      assert.equal(outcome.result.status, "blocked", outcome.result.message);
      assert.match(
        outcome.result.message,
        /GitHub did not confirm.*strict freshness/,
      );
    });
});

test("retains partial classic changes and retries only missing freshness", (t) => {
  const protection = classicProtection({
    strict: false,
    contexts: ["build"],
    checks: [{ context: "security", app_id: 42 }],
  });
  const scenario = setup(t, {
    state: {
      settings: matchingSettings,
      branchProtection: protection,
      failAtMutation: 2,
    },
  });
  const partial = scenario.invoke({ overwriteAllowed: true });
  assert.equal(partial.result.status, "blocked", partial.result.message);
  assert.match(
    partial.result.message,
    /Confirmed partial effects: required PR metadata through main branch protection/,
  );
  const retry = scenario.invoke({ overwriteAllowed: true });
  assert.equal(retry.result.status, "changed", retry.result.message);
  assert.deepEqual(scenario.readState().branchProtection, {
    ...protection,
    required_status_checks: {
      ...protection.required_status_checks,
      strict: true,
      contexts: ["build", checkName],
    },
  });
  assert.deepEqual(scenario.readState().mutationLog, [
    "add branch status check",
    "enable branch freshness",
  ]);
  assert.equal(scenario.invoke().result.status, "unchanged");
});

test("off Actions, setup requires PR metadata without the workflow or an Actions policy", (t) => {
  for (const checks of ["runner", "self-reported"]) {
    const scenario = setup(t, { state: { policies: [], workflow: "absent" } });
    const first = scenario.invoke({ checks });
    assert.equal(first.status, 0, first.stderr);
    assert.equal(first.result.status, "changed");
    assert.match(first.result.message, /created required-check ruleset/);
    assert.doesNotMatch(first.result.message, /Actions event policy/);
    const state = scenario.readState();
    assert.deepEqual(state.rulesets, [canonicalRuleset({ id: 100 })]);
    assert.deepEqual(state.policies, []);
    assert.ok(
      !state.requests.some(
        (request) =>
          request.includes("/contents/") || request.includes("/actions/"),
      ),
      state.requests.join("\n"),
    );
    const repeat = scenario.invoke({ checks });
    assert.equal(repeat.result.status, "unchanged");
    assert.equal(scenario.readState().mutations, state.mutations);
  }
});

test("off Actions on a plan-limited private repository, setup reports merge's enforcement", (t) => {
  for (const checks of ["runner", "self-reported"]) {
    const scenario = setup(t, {
      state: {
        private: true,
        workflow: "absent",
        forbidden: { protection: planLimit, rulesets: planLimit },
      },
    });
    const before = snapshot(scenario.project.root);
    for (const status of ["changed", "unchanged"]) {
      const run = scenario.invoke({ checks, overwriteAllowed: true });
      assert.equal(run.status, 0, run.stderr);
      assert.equal(run.result.status, status);
      assert.match(
        run.result.message,
        /Requiring `PR metadata` is unavailable because GitHub offers neither branch protection nor rulesets/,
      );
      assert.match(
        run.result.message,
        new RegExp(
          `At the \`${checks}\` check location, merge's trusted \`\\.github/required-checks\\.json\` enforces the gate`,
        ),
      );
      assert.doesNotMatch(run.result.message, /next adoption or update/);
      assert.doesNotMatch(run.result.message, /through the owner/);
    }
    const state = scenario.readState();
    assert.deepEqual(state.mutationLog, ["update squash settings"]);
    assert.ok(
      !state.requests.some((request) => request.includes("/contents/")),
    );
    assertProjectUnchanged(before, scenario);
  }
});

test("an explicit github location keeps setup unchanged and an unknown one blocks", (t) => {
  const github = setup(t, { state: { workflow: "absent" } });
  const deferred = github.invoke({ checks: "github", overwriteAllowed: true });
  assert.equal(deferred.result.status, "changed");
  assert.match(deferred.result.message, deferredRequirement);
  assert.ok(github.readState().requests.includes(workflowRead));

  for (const checks of ["actions", "", 1, null]) {
    const scenario = setup(t);
    const run = scenario.invoke({ checks });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.result.status, "blocked");
    assert.match(run.result.message, /check location/);
    assert.equal(scenario.readState().mutations ?? 0, 0);
  }
});
