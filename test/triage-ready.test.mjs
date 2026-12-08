import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { connect } from "../vendor/postern/postern.mjs";
import { pathToFileURL } from "node:url";
import { installedValidator } from "./helpers/installed-validator.mjs";
import { contractWorld } from "./helpers/contract-world.mjs";
import { ticketBody } from "./helpers/issue-contracts.mjs";
import { main } from "../.agents/skills/triage/ready.mjs";
import {
  resultFormat,
  issueContractObservation,
  issueContractResult,
} from "../vendor/repo-canon/validate-issue-contract.mjs";

const revision = `sha256:${"a".repeat(64)}`;
const label = "state:ready";
const model = "model:gpt-6.1-sol@high";
const skip = {
  name: "factory:skip",
  color: "c5def5",
  description: "Ready agent work the factory must not pick up",
};
const time = "2026-10-25T12:00:00Z";
const policyRevision = "b".repeat(40);
const page = (nodes) => ({
  nodes,
  pageInfo: { hasNextPage: false, endCursor: null },
});
const event = (
  id,
  name = label,
  actor = "maintainer",
  action = "labeled",
  at = time,
) => ({
  id,
  event: action,
  label: { name },
  actor: { login: actor, type: "User" },
  created_at: at,
});

const { examples } = JSON.parse(
  readFileSync(
    new URL("./fixtures/issue-contract-v5.json", import.meta.url),
    "utf8",
  ),
);
const absentExample = examples.find(({ name }) => name === "absent grant");
const absentVerdict = JSON.parse(
  absentExample.line.slice("<!-- repo-canon:issue-contract-state ".length, -4),
);

function verdict(state, events, observation, options) {
  const bodyEdit = { id: "created:ISSUE_42", editedAt: null };
  const source = {
    ...absentVerdict.contract.source,
    edit: options.verdictSourceEdit ?? bodyEdit,
  };
  const status =
    state.grantStatus ?? (state.status === "approved" ? "current" : "absent");
  const ended = status === "stale" || status === "withdrawn";
  const applied =
    events.find(({ id }) => String(id) === state.reviewEventId) ??
    (ended &&
      events.findLast(
        ({ event, label: eventLabel }) =>
          event === "labeled" && eventLabel.name === label,
      ));
  return {
    ...absentVerdict,
    contract: {
      ...absentVerdict.contract,
      kind: state.kind ?? "triaged Agent Brief",
      revision: state.revision,
      source,
      publishedAt: time,
    },
    grant: {
      ...absentVerdict.grant,
      status,
      grantor:
        status === "current"
          ? state.reviewer
          : ended
            ? applied?.actor.login
            : null,
      revision: applied ? state.revision : null,
      source: applied ? source : null,
      application: applied
        ? {
            id: String(applied.id),
            label,
            actor: applied.actor.login,
            at: applied.created_at,
          }
        : null,
      endedBy: ended
        ? {
            kind: status === "stale" ? "source-changed" : "ready-removed",
            id: status === "stale" ? "EDIT_BODY_1" : state.observedEventId,
            at: time,
          }
        : null,
      reason: state.rejectionReason ?? null,
      ...options.grant,
    },
    observation: {
      digest: observation,
      bodyEdit: options.verdictObservationEdit ?? bodyEdit,
      commentEdits: [],
    },
    observedStops: options.observedStops ?? [],
    evaluation: {
      ...absentVerdict.evaluation,
      evaluatedAt: time,
      observedEventId: state.observedEventId ?? state.reviewEventId ?? null,
    },
  };
}

async function exercise(options = {}, command = main) {
  const actor = {
    login: "maintainer",
    type: "User",
    ...options.actor,
  };
  const repository = options.repository ?? "owner/repo";
  const [owner, name] = repository.split("/");
  const requests = [];
  const labels = [...(options.labels ?? ["type:enhancement", "state:triage"])];
  const repositoryLabels = [
    ...(options.repositoryLabels ?? [
      { name: model, color: "abcdef", description: "Existing model" },
      { ...skip },
    ]),
  ];
  const events = [...(options.events ?? [])];
  if (labels.includes("state:triage"))
    events.unshift(event(99, "state:triage"));
  let phase = "before";
  let waits = 0;
  // An incomplete contract's current result approves nothing; an earlier
  // unversioned line carried the previous state under its notice.
  let state = {
    status: "awaiting-review",
    revision,
    observedEventId: null,
    ...(options.incomplete && !options.legacy
      ? { status: "needs-attention", revision: null }
      : {}),
    ...options.state,
  };
  let ownEvent;
  let clock = Date.parse(options.now ?? "2026-10-25T12:00:05Z");
  const json = (data, status = 200, headers = {}) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { "content-type": "application/json", ...headers },
    });
  const fetch = async (input, init = {}) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ method, path: url.pathname, body });
    if (url.pathname.endsWith("/actions/variables/REPO_CANON_RUNNER_ACCOUNT"))
      return options.runnerAccount
        ? json({
            name: "REPO_CANON_RUNNER_ACCOUNT",
            value: options.runnerAccount,
          })
        : json(
            { message: "Variable unavailable" },
            options.variableFailure ?? 404,
          );
    if (options.failure)
      return json({ message: "Fixture failure" }, options.failure);
    if (
      url.pathname === "/user" ||
      body?.query?.includes("TriageActingAccount")
    )
      throw new Error(
        "Readiness must consume the verdict without reading the caller's identity.",
      );
    if (
      url.pathname === "/graphql" &&
      body.query.includes("PinnedFilesRevision")
    ) {
      assert.equal(body.variables.owner, owner);
      assert.equal(body.variables.name, name);
      if (options.policyFailure)
        return json({ message: "Policy unavailable" }, options.policyFailure);
      if (options.policyErrors)
        return json({ errors: [{ message: "Unavailable" }] });
      return json({
        data: {
          repository: {
            nameWithOwner: repository,
            defaultBranchRef: {
              name: "main",
              target: { __typename: "Commit", oid: policyRevision },
            },
            ...options.destination,
          },
        },
      });
    }
    if (
      url.pathname === "/graphql" &&
      body.query.includes("query PinnedFiles(")
    ) {
      assert.equal(body.variables.revision, policyRevision);
      assert.equal(
        body.variables.rules,
        `${policyRevision}:.repo-standards/rules/factory-workflow.md`,
      );
      assert.equal(
        body.variables.configuration,
        `${policyRevision}:.scriptorium/config.json`,
      );
      const selectedConfiguration =
        body.variables.configuration ===
        `${policyRevision}:.factory/config.json`
          ? options.legacyConfiguration
          : options.configuration;
      if (options.rulesFailure)
        return json({ message: "Rules unavailable" }, options.rulesFailure);
      if (options.rulesErrors)
        return json({ errors: [{ message: "Rules unavailable" }] });
      return json({
        data: {
          repository: {
            commit: { __typename: "Commit", oid: policyRevision },
            rules:
              options.factory === false
                ? null
                : {
                    __typename: "Blob",
                    text: "factory rules",
                    isTruncated: false,
                  },
            configuration:
              options.factory === false || selectedConfiguration === null
                ? null
                : {
                    __typename: "Blob",
                    text: JSON.stringify(
                      selectedConfiguration ?? {
                        labels: { ready: label },
                        modelLabelPrefix: "model:",
                      },
                    ),
                    isTruncated: false,
                  },
            ...options.policyFiles,
          },
        },
      });
    }
    if (
      url.pathname === "/graphql" &&
      body.query.includes("ContractSourceEdits")
    )
      return json({
        data: {
          nodes: body.variables.ids.map((id) => ({
            id,
            lastEditedAt: options.bodyEdit?.editedAt ?? null,
            userContentEdits: {
              nodes: options.bodyEdit?.editedAt
                ? [{ ...options.bodyEdit, deletedAt: null }]
                : [],
            },
          })),
        },
      });
    if (url.pathname === "/graphql")
      return json({
        data: {
          repository: {
            issue: {
              number: 42,
              fullDatabaseId: "42",
              id: "ISSUE_42",
              url: "https://github.com/owner/repo/issues/42",
              state: options.closed ? "CLOSED" : "OPEN",
              title: "Fixture request",
              body: options.body ?? "Intake",
              createdAt: time,
              lastEditedAt: options.bodyEdit?.editedAt ?? null,
              author: { __typename: "User", login: "reporter" },
              labels: page(labels.map((name) => ({ name }))),
              parent: null,
              subIssuesSummary: { total: options.parent ? 1 : 0 },
              subIssues: page(
                options.parent
                  ? [
                      {
                        number: 43,
                        state: "OPEN",
                        repository: { nameWithOwner: "owner/repo" },
                      },
                    ]
                  : [],
              ),
              blockedBy: page([]),
              timelineItems: {
                nodes: options.linkTime
                  ? [{ createdAt: options.linkTime }]
                  : [],
              },
            },
          },
        },
      });
    if (url.pathname.endsWith("/events")) return json(events);
    if (url.pathname.endsWith("/comments")) {
      const heading =
        options.heading ??
        (options.incomplete
          ? "## Issue contract needs attention\n\n- Complete Acceptance criteria."
          : state.status === "approved"
            ? "## Issue contract readiness recorded"
            : "## Issue contract awaiting review");
      const observed = options.v2 || options.v5;
      const v2 = observed
        ? {
            format: "repo-canon/issue-contract-state/v2",
            label: state.label ?? null,
            reviewer: state.reviewer ?? null,
            reviewEventId: state.reviewEventId ?? null,
            observedEventId: state.observedEventId ?? null,
            kind: "triaged Agent Brief",
            source: {
              type: "issue-body",
              editedAt: null,
              editId: "created:ISSUE_42",
            },
            event: { kind: null, actor: null, label: null, commentId: null },
            evaluatedAt: time,
            sourceInvalidation: null,
            publishedAt: time,
            rejectionReason: null,
            rejectedCreationLabel: null,
            selection: {
              mode: "body",
              cutoff: {
                id: "a".repeat(40),
                release: "v1",
                sha: "b".repeat(40),
                epoch: time,
              },
              state: "migrated",
              reason: null,
            },
            factoryTriage: null,
            observation:
              options.staleObservation && waits === 0
                ? `sha256:${"a".repeat(64)}`
                : issueContractObservation({
                    issue: {
                      nodeId: "ISSUE_42",
                      body: options.body ?? "Intake",
                      labels,
                    },
                    comments: [],
                    validatorLogin: options.resultAuthor,
                    sourceEdits: {
                      ISSUE_42: { id: "created:ISSUE_42", editedAt: null },
                    },
                    events: events.map((change) => ({
                      id: change.id,
                      action: change.event === "labeled" ? "added" : "removed",
                      label: change.label.name,
                      actor: change.actor,
                      time: change.created_at,
                    })),
                  }),
          }
        : {};
      const stateLine =
        options.stateLine ??
        `<!-- repo-canon:issue-contract-state ${JSON.stringify(options.v5 ? verdict(state, events, v2.observation, options) : options.legacy ? state : { format: options.format ?? resultFormat, ...state, ...v2 })} -->`;
      const feedback = {
        id: 10,
        node_id: "COMMENT_10",
        html_url: "https://github.com/owner/repo/issues/42#issuecomment-10",
        // The current result format unless the fixture asks for another,
        // or for the earlier unversioned line.
        body: `<!-- repo-canon:issue-contract-feedback -->\n${stateLine}\n${heading}`,
        user: {
          login: options.resultAuthor ?? "github-actions[bot]",
          type: "Bot",
        },
        created_at: time,
        updated_at: time,
      };
      return json(options.missingNotice ? [] : [feedback]);
    }
    if (url.pathname === `/repos/${repository}/labels`) {
      if (options.labelFailure)
        return json({ message: "Label unavailable" }, options.labelFailure);
      if (method === "GET") return json(repositoryLabels);
      if (method === "POST") {
        if (
          options.createFailure &&
          (!options.createFailureLabel ||
            options.createFailureLabel === body.name)
        )
          return json(
            { message: "Label creation refused" },
            options.createFailure,
          );
        repositoryLabels.push(body);
        return json(body, 201);
      }
    }
    if (
      method === "DELETE" &&
      url.pathname.endsWith(`/labels/${encodeURIComponent("state:triage")}`)
    ) {
      labels.splice(labels.indexOf("state:triage"), 1);
      return new Response(null, { status: 204 });
    }
    if (
      method === "DELETE" &&
      url.pathname.endsWith(`/labels/${encodeURIComponent(label)}`)
    ) {
      labels.splice(labels.indexOf(label), 1);
      events.push(
        event(200, label, "maintainer", "unlabeled", "2026-10-25T12:00:02Z"),
      );
      phase = "removed";
      return new Response(null, { status: 204 });
    }
    if (method === "POST" && url.pathname.endsWith("/labels")) {
      // Reject unprovisioned required companions instead of masking unsafe
      // readiness requests with GitHub's implicit label behavior.
      for (const name of body.labels) {
        if (
          (name === skip.name ||
            name.startsWith(
              options.configuration?.modelLabelPrefix ?? "model:",
            )) &&
          !repositoryLabels.some((entry) => entry.name === name)
        )
          return json(
            { message: `Required label ${name} does not exist` },
            422,
          );
      }
      // Companions added without readiness record only their own events.
      if (!body.labels.includes(label)) {
        if (options.addFailure)
          return json({ message: "Labels refused" }, options.addFailure);
        for (const name of body.labels)
          if (!labels.includes(name)) {
            labels.push(name);
            events.push(
              event(
                150 + events.length,
                name,
                actor.login,
                "labeled",
                "2026-10-25T12:00:01Z",
              ),
            );
          }
        return json([]);
      }
      for (const name of body.labels)
        if (!labels.includes(name)) labels.push(name);
      ownEvent = event(
        300,
        label,
        actor.login,
        "labeled",
        "2026-10-25T12:00:03Z",
      );
      ownEvent.actor = actor;
      events.push(ownEvent);
      phase = "applied";
      return json([]);
    }
    throw new Error(`Unexpected fixture request ${method} ${url.pathname}`);
  };
  const connection = connect(`https://github.com/${repository}`, {
    credential: "fixture",
    fetch,
  });
  const pause = async () => {
    assert.ok(++waits < 10, "command did not settle within fixture snapshots");
    if (phase === "removed")
      state = {
        status: "awaiting-review",
        revision,
        observedEventId: "200",
        grantStatus: "withdrawn",
        rejectionReason: "Readiness was removed.",
        ...options.afterRemoval,
      };
    else if (phase === "applied")
      state = {
        status: "approved",
        revision,
        label,
        reviewer: actor.login,
        reviewEventId: String(ownEvent.id),
        ...options.after,
      };
    clock += 2000;
    options.onWait?.({ phase, state, events, labels, waits, requests });
  };
  let code;
  let error;
  try {
    code = await command(
      options.argv ?? [
        "42",
        revision,
        model,
        "factory:skip",
        ...(options.args ?? []),
      ],
      connection,
      pause,
      () => clock,
    );
  } catch (caught) {
    error = caught;
  }
  return { code, error, requests, waits, labels, repositoryLabels };
}

const writes = (result) =>
  result.requests.filter(
    ({ method, path }) => method !== "GET" && path !== "/graphql",
  );

test("accepts the reviewed revision with companion labels and confirms the acting reviewer", async () => {
  const result = await exercise();
  assert.equal(result.error, undefined);
  assert.equal(result.code, 0);
  assert.deepEqual(writes(result), [
    {
      method: "POST",
      path: "/repos/owner/repo/issues/42/labels",
      body: { labels: [model, "factory:skip", label] },
    },
  ]);
  assert.ok(result.waits > 0);
});

test("provisions a missing skip label before applying skip-route readiness", async () => {
  const result = await exercise({
    repositoryLabels: [
      { name: model, color: "abcdef", description: "Existing model" },
    ],
  });
  assert.equal(result.error, undefined);
  assert.equal(result.code, 0);
  assert.deepEqual(writes(result), [
    { method: "POST", path: "/repos/owner/repo/labels", body: skip },
    {
      method: "POST",
      path: "/repos/owner/repo/issues/42/labels",
      body: { labels: [model, skip.name, label] },
    },
  ]);
});

test("refuses a changed revision without applying labels", async () => {
  const result = await exercise({
    state: { revision: `sha256:${"b".repeat(64)}` },
  });
  assert.match(
    result.error?.message ?? "",
    /reviewed revision.*current revision/i,
  );
  assert.deepEqual(writes(result), []);
});

test("refuses incomplete feedback even when it carries the old awaiting state", async () => {
  const result = await exercise({ legacy: true, incomplete: true });
  assert.match(result.error?.message ?? "", /Complete Acceptance criteria/);
  assert.deepEqual(writes(result), []);
});

test("factory destinations refuse conflicting model labels without writes", async () => {
  const result = await exercise({
    labels: ["type:enhancement", "model:other"],
  });
  assert.match(result.error?.message ?? "", /exactly one model:/);
  assert.deepEqual(writes(result), []);
});

test("factory Bot and App readiness reaches the validator, whose verdict decides it", async () => {
  for (const type of ["Bot", "App"]) {
    const actor = { login: "helper[bot]", type };
    const approved = await exercise({ actor });
    assert.equal(approved.error, undefined);
    assert.equal(approved.code, 0);
    const rejected = await exercise({
      actor,
      after: {
        status: "awaiting-review",
        observedEventId: "300",
        reviewEventId: undefined,
        rejectionReason: "@helper[bot] is not authorized to grant readiness.",
      },
    });
    assert.match(rejected.error?.message ?? "", /not authorized/);
    assert.equal(writes(rejected).length, 1);
  }
});

test("the model prefix and ready label come from the destination's pinned factory configuration", async () => {
  const configuration = (ready, modelLabelPrefix) => ({
    labels: { ready },
    modelLabelPrefix,
  });
  const llm = await exercise({
    configuration: configuration(label, "llm:"),
    repositoryLabels: [],
    argv: ["42", revision, model],
  });
  assert.match(llm.error?.message ?? "", /exactly one llm: label/);
  assert.deepEqual(writes(llm), []);
  const created = await exercise({
    configuration: configuration(label, "llm:"),
    repositoryLabels: [],
    argv: ["42", revision, "llm:fast"],
  });
  assert.equal(created.error, undefined);
  assert.deepEqual(writes(created)[0].body, {
    name: "llm:fast",
    color: "5319e7",
    description: "Factory model: fast",
  });
  // A factory whose ready label is another one asks no model of this one.
  const other = await exercise({
    configuration: configuration("ready-for-agent", "model:"),
    argv: ["42", revision],
  });
  assert.equal(other.error, undefined);
  assert.deepEqual(writes(other), [
    {
      method: "POST",
      path: "/repos/owner/repo/issues/42/labels",
      body: { labels: [label] },
    },
  ]);
  for (const options of [
    { configuration: null },
    { configuration: { labels: { ready: label } } },
    { configuration: configuration(label, " ") },
    { policyFiles: { configuration: { __typename: "Tree" } } },
  ]) {
    const result = await exercise(options);
    assert.match(result.error?.message ?? "", /factory applicability/);
    assert.deepEqual(writes(result), []);
  }
});

test("factory agent readiness requires exactly one effective model label", async () => {
  for (const options of [
    { argv: ["42", revision] },
    { argv: ["42", revision, model, "model:other"] },
    { labels: [model, "model:other"], argv: ["42", revision] },
    { labels: ["model:other"], argv: ["42", revision, model] },
  ]) {
    const result = await exercise(options);
    assert.match(result.error?.message ?? "", /exactly one model:/);
    assert.deepEqual(writes(result), []);
  }
  for (const companions of [[], [model]]) {
    const result = await exercise({
      labels: [model],
      argv: ["42", revision, ...companions],
    });
    assert.equal(result.error, undefined);
    assert.equal(result.code, 0);
  }
});

test("parents, specifications and standard repositories need no model", async () => {
  for (const options of [
    { parent: true, linkTime: time },
    {
      labels: [],
      body: "### Problem Statement\nGroup the work.\n### Solution\nDeliver tickets.",
    },
    {
      labels: ["type:bug", "type:enhancement"],
      body: "### Problem Statement\nGroup the work.\n### Solution\nDeliver tickets.",
    },
    { factory: false },
  ]) {
    const result = await exercise({
      argv: ["42", revision],
      ...options,
    });
    assert.equal(result.error, undefined);
    assert.equal(result.code, 0);
    assert.equal(writes(result).length, 1);
  }
});

test("creates a missing chosen repository model once before applying readiness", async () => {
  for (const chosen of [model, "model:provider/another@low"]) {
    const result = await exercise({
      repository: "other/destination",
      repositoryLabels: [],
      argv: ["42", revision, chosen],
    });
    assert.equal(result.error, undefined);
    assert.equal(result.code, 0);
    assert.deepEqual(writes(result), [
      {
        method: "POST",
        path: "/repos/other/destination/labels",
        body: {
          name: chosen,
          color: "5319e7",
          description: `Factory model: ${chosen.slice(6)}`,
        },
      },
      {
        method: "POST",
        path: "/repos/other/destination/issues/42/labels",
        body: { labels: [chosen, label] },
      },
    ]);
    assert.ok(result.labels.includes(chosen));
  }
});

test("reuses an existing repository model without changing its metadata", async () => {
  const existing = {
    name: model,
    color: "123456",
    description: "Owner's description",
  };
  for (const labels of [[], [model]]) {
    const result = await exercise({
      labels,
      repositoryLabels: [existing],
      argv: ["42", revision, model],
    });
    assert.equal(result.error, undefined);
    assert.deepEqual(result.repositoryLabels, [existing]);
    assert.equal(writes(result).length, 1);
    assert.ok(result.labels.includes(model));
  }
});

test("label lookup and creation failures never grant readiness", async () => {
  for (const failure of [403, 422, 503]) {
    for (const options of [
      { labelFailure: failure },
      { createFailure: failure },
    ]) {
      const result = await exercise({ repositoryLabels: [], ...options });
      assert.ok(result.error);
      assert.equal(result.labels.includes(label), false);
      assert.equal(
        writes(result).some(({ path }) => path.includes("/issues/")),
        false,
      );
    }
  }
});

test("the installed readiness command enforces models and provisions missing labels", async (t) => {
  const target = installedValidator(t, ".agents/skills/triage/ready.mjs");
  const command = (await import(pathToFileURL(target).href)).main;
  const missing = await exercise({ argv: ["42", revision] }, command);
  assert.match(missing.error?.message ?? "", /exactly one model:/);
  assert.deepEqual(writes(missing), []);
  const created = await exercise({ repositoryLabels: [] }, command);
  assert.equal(created.error, undefined);
  assert.equal(created.code, 0);
  assert.equal(created.repositoryLabels.length, 2);
  assert.ok(created.labels.includes(model));
  const specification = await exercise(
    {
      labels: [],
      body: "### Problem Statement\nGroup work.",
      argv: ["42", revision],
    },
    command,
  );
  assert.equal(specification.error, undefined);
});

async function readinessCommands(t) {
  const target = installedValidator(t, ".agents/skills/triage/ready.mjs");
  return [main, (await import(pathToFileURL(target).href)).main];
}

test("the bridge still applies readiness using pre-R1 model applicability", async (t) => {
  const blob = (text) => ({ __typename: "Blob", text, isTruncated: false });
  const bridgeRules = readFileSync(
    new URL("../rules/factory-workflow.md", import.meta.url),
    "utf8",
  );
  const companion = "ops-model:fast";
  for (const command of await readinessCommands(t)) {
    const options = {
      configuration: {
        labels: { ready: label },
        modelLabelPrefix: "ops-model:",
      },
      repositoryLabels: [
        { name: companion, color: "5319e7", description: "Existing model" },
      ],
    };
    const approved = await exercise(
      { ...options, argv: ["42", revision, companion] },
      command,
    );
    assert.equal(approved.error, undefined);
    assert.deepEqual(
      writes(approved).map(({ body }) => body.labels),
      [[companion, label]],
    );

    const refused = await exercise(
      {
        ...options,
        policyFiles: {
          rules: blob(bridgeRules),
          roleOverrides: blob('{"version":1,"modelLabelPrefix":false}'),
        },
        argv: ["42", revision],
      },
      command,
    );
    assert.match(refused.error?.message ?? "", /exactly one ops-model: label/);
    assert.deepEqual(writes(refused), []);

    for (const exempt of [
      {
        configuration: {
          labels: { ready: "ops-ready" },
          modelLabelPrefix: "ops-model:",
        },
      },
      {
        factory: false,
        policyFiles: {
          configuration: blob(JSON.stringify(options.configuration)),
        },
      },
    ]) {
      const result = await exercise(
        { ...exempt, argv: ["42", revision] },
        command,
      );
      assert.equal(result.error, undefined);
      assert.deepEqual(
        writes(result).map(({ body }) => body.labels),
        [[label]],
      );
    }

    for (const { requests } of [approved, refused]) {
      assert.equal(
        requests.some(
          ({ path, body }) =>
            path.includes("/git/trees/") ||
            Object.values(body?.variables ?? {}).some(
              (value) =>
                typeof value === "string" &&
                value.endsWith(":.github/factory-label-roles.json"),
            ),
        ),
        false,
      );
    }
  }
});

test("source and installed skip routes provision both missing labels before readiness", async (t) => {
  for (const command of await readinessCommands(t)) {
    const result = await exercise({ repositoryLabels: [] }, command);
    assert.equal(result.error, undefined);
    assert.equal(result.code, 0);
    assert.deepEqual(writes(result), [
      {
        method: "POST",
        path: "/repos/owner/repo/labels",
        body: {
          name: model,
          color: "5319e7",
          description: "Factory model: gpt-6.1-sol@high",
        },
      },
      { method: "POST", path: "/repos/owner/repo/labels", body: skip },
      {
        method: "POST",
        path: "/repos/owner/repo/issues/42/labels",
        body: { labels: [model, skip.name, label] },
      },
    ]);
  }
});

test("source and installed skip routes provision skip with an already attached model", async (t) => {
  for (const command of await readinessCommands(t)) {
    const result = await exercise(
      {
        labels: [model],
        repositoryLabels: [
          { name: model, color: "abcdef", description: "Model" },
        ],
        argv: ["42", revision, skip.name, skip.name],
      },
      command,
    );
    assert.equal(result.error, undefined);
    assert.equal(result.code, 0);
    assert.deepEqual(writes(result), [
      { method: "POST", path: "/repos/owner/repo/labels", body: skip },
      {
        method: "POST",
        path: "/repos/owner/repo/issues/42/labels",
        body: { labels: [skip.name, label] },
      },
    ]);
    assert.ok(result.labels.includes(model));
  }
});

test("source and installed skip routes preserve existing customized skip metadata", async (t) => {
  const customized = {
    name: skip.name,
    color: "123456",
    description: "Owner choice",
  };
  const existing = [
    { name: model, color: "abcdef", description: "Model" },
    customized,
  ];
  for (const command of await readinessCommands(t)) {
    const result = await exercise({ repositoryLabels: existing }, command);
    assert.equal(result.error, undefined);
    assert.equal(result.code, 0);
    assert.deepEqual(result.repositoryLabels, existing);
    assert.deepEqual(writes(result), [
      {
        method: "POST",
        path: "/repos/owner/repo/issues/42/labels",
        body: { labels: [model, skip.name, label] },
      },
    ]);
  }
});

test("source and installed skip lookup or creation failures prevent readiness", async (t) => {
  for (const command of await readinessCommands(t)) {
    for (const failure of [403, 422, 503]) {
      for (const options of [
        { labelFailure: failure },
        { createFailure: failure, createFailureLabel: skip.name },
      ]) {
        const result = await exercise(
          { repositoryLabels: [], ...options },
          command,
        );
        assert.match(
          result.error?.message ?? "",
          /Label unavailable|Label creation refused/,
        );
        assert.equal(result.code, undefined);
        assert.equal(result.labels.includes(label), false);
        assert.equal(
          writes(result).some(({ path }) => path.includes("/issues/")),
          false,
        );
        if (options.createFailure)
          assert.deepEqual(
            result.repositoryLabels.map(({ name }) => name),
            [model],
          );
      }
    }
  }
});

test("ordinary source and installed readiness never provisions or attaches skip implicitly", async (t) => {
  for (const command of await readinessCommands(t)) {
    for (const factory of [true, false]) {
      for (const repositoryLabels of [[], [skip]]) {
        const result = await exercise(
          {
            factory,
            repositoryLabels,
            argv: ["42", revision, ...(factory ? [model] : [])],
          },
          command,
        );
        assert.equal(result.error, undefined);
        assert.equal(result.code, 0);
        assert.equal(result.labels.includes(skip.name), false);
        assert.equal(
          writes(result).some(({ body }) => body?.name === skip.name),
          false,
        );
      }
    }
  }
});

test("reports a rejection after its own event but ignores an earlier rejection", async () => {
  const stale = await exercise({
    state: { rejectionReason: "Old attempt rejected." },
  });
  assert.equal(stale.error, undefined);
  const rejected = await exercise({
    after: {
      status: "awaiting-review",
      observedEventId: "300",
      reviewEventId: undefined,
      rejectionReason: "Not authorized for readiness.",
    },
  });
  assert.match(rejected.error?.message ?? "", /Not authorized for readiness/);
  assert.equal(writes(rejected).length, 1);
});

test("reapplies a parent's approved readiness at or before its latest sub-issue link", async () => {
  for (const at of [time, "2026-10-25T11:59:59Z"]) {
    const result = await exercise({
      parent: true,
      linkTime: time,
      labels: [label],
      events: [event(100, label, "maintainer", "labeled", at)],
      state: {
        status: "approved",
        label,
        reviewer: "maintainer",
        observedEventId: undefined,
        reviewEventId: "100",
      },
    });
    assert.equal(result.error, undefined);
    assert.equal(result.code, 0);
    assert.deepEqual(
      writes(result).map(({ method }) => method),
      ["DELETE", "POST"],
    );
  }
});

test("waits for the latest relevant timeline event before applying anything", async () => {
  const result = await exercise({
    events: [
      event(90, "model:ignored"),
      event(100, label, "maintainer", "unlabeled"),
    ],
    onWait({ phase, state, waits, requests }) {
      if (phase === "before") {
        assert.equal(
          requests.some(({ method }) => method === "DELETE"),
          false,
        );
        assert.equal(
          requests.some(({ path }) => path.endsWith("/labels")),
          false,
        );
        assert.equal(waits, 1);
        state.observedEventId = "100";
      }
    },
  });
  assert.equal(result.error, undefined);
  assert.equal(result.code, 0);
  assert.equal(result.waits, 2);
});

test("waits beyond the notice's second before applying readiness", async () => {
  const result = await exercise({ now: time });
  assert.equal(result.error, undefined);
  assert.equal(result.waits, 2);
});

test("a parent waits until its latest sub-issue link appears", async () => {
  const options = {
    parent: true,
    onWait({ phase }) {
      if (phase === "before") options.linkTime = time;
    },
  };
  const result = await exercise(options);
  assert.equal(result.error, undefined);
  assert.equal(result.code, 0);
  assert.equal(result.waits, 2);
});

test("requires an approval associated with the latest application and reviewed revision", async () => {
  for (const after of [
    { reviewer: "somebody-else" },
    { revision: `sha256:${"b".repeat(64)}` },
  ]) {
    const result = await exercise({ after });
    assert.match(
      result.error?.message ?? "",
      /latest readiness application|reviewed revision/,
    );
  }
});

test("rejects invalid invocations and failed platform reads without writes", async () => {
  for (const argv of [
    [],
    ["42"],
    ["42", revision],
    ["42", revision, "state:owner"],
    ["42", "sha256:invalid"],
    ["42", revision, "--repo"],
    ["42", revision, "model:a", "model:b"],
  ]) {
    const result = await exercise({ argv });
    assert.ok(result.error);
    assert.deepEqual(writes(result), []);
  }
  for (const failure of [401, 403, 429, 503]) {
    const result = await exercise({ failure });
    assert.ok(result.error);
    assert.deepEqual(writes(result), []);
  }
});

test("the installed triage command resolves the declared bundle without npm", async (t) => {
  const target = installedValidator(t, ".agents/skills/triage/ready.mjs");
  const command = (await import(pathToFileURL(target).href)).main;
  for (const factory of [false, true]) {
    for (const actor of [
      { login: "maintainer", type: "User" },
      { login: "helper[bot]", type: "Bot" },
      { login: "helper[bot]", type: "App" },
    ]) {
      const result = await exercise({ factory, actor }, command);
      assert.equal(result.error, undefined);
      assert.equal(result.code, 0);
    }
  }
});

test("refuses feedback that retains a state without reporting a complete contract", async () => {
  for (const options of [
    { legacy: true, heading: "## Issue contract structure corrected" },
    {
      state: { status: "no-contract", revision: null },
      heading: "## Issue contract not required",
    },
  ]) {
    const result = await exercise(options);
    assert.match(
      result.error?.message ?? "",
      /complete contract awaiting review/,
    );
    assert.deepEqual(writes(result), []);
  }
});

test("refuses an incomplete contract by its result status in either format", async () => {
  for (const legacy of [false, true]) {
    const result = await exercise({ legacy, incomplete: true });
    assert.match(result.error?.message ?? "", /Incomplete contract/);
    assert.deepEqual(writes(result), []);
  }
});

test("reads the earlier unversioned result line", async () => {
  const result = await exercise({ legacy: true });
  assert.equal(result.error, undefined);
  assert.equal(result.code, 0);
});

test("refuses a result of an unknown format without writes", async () => {
  const result = await exercise({
    format: "repo-canon/issue-contract-state/v2",
  });
  assert.match(result.error?.message ?? "", /unknown format/);
  assert.deepEqual(writes(result), []);
});

test("applies readiness again after a notice that reports removed readiness", async () => {
  const result = await exercise({
    heading:
      "## Issue contract readiness removed\n\nReadiness was removed: `state:reporter` was applied after the review and supersedes its readiness.",
  });
  assert.equal(result.error, undefined);
  assert.equal(result.code, 0);
  assert.ok(writes(result)[0].body.labels.includes("state:ready"));
});

test("validator cleanup does not hide a rejection of the command's label event", async () => {
  const result = await exercise({
    after: {
      status: "awaiting-review",
      observedEventId: "300",
      reviewEventId: undefined,
      rejectionReason: "Review authority refused.",
    },
    onWait({ phase, events, labels }) {
      if (phase === "applied") {
        labels.splice(labels.indexOf(label), 1);
        events.push(event(301, label, "github-actions[bot]", "unlabeled"));
      }
    },
  });
  assert.match(result.error?.message ?? "", /Review authority refused/);
});

test("standard destinations permit Bot and App reviewers with validator-confirmed readiness", async () => {
  for (const actor of [
    { login: "helper[bot]", type: "Bot" },
    { login: "helper[bot]", type: "App" },
  ]) {
    const result = await exercise({
      factory: false,
      actor,
      argv: ["42", revision],
    });
    assert.equal(result.error, undefined);
    assert.equal(result.code, 0);
    assert.equal(writes(result).length, 1);
  }
});

test("a person retains revision-bound readiness in both destination policies", async () => {
  for (const factory of [false, true]) {
    const result = await exercise({
      factory,
      argv: ["42", revision, ...(factory ? [model] : [])],
    });
    assert.equal(result.error, undefined);
    assert.equal(result.code, 0);
  }
});

test("model policy follows the connected destination rather than this factory checkout", async () => {
  for (const factory of [false, true]) {
    const result = await exercise({
      factory,
      repository: "other/selected",
      argv: ["42", revision, "--repo", "other/selected"],
    });
    if (factory) {
      assert.match(result.error?.message ?? "", /exactly one model:/);
      assert.deepEqual(writes(result), []);
    } else {
      assert.equal(result.error, undefined);
      assert.equal(
        writes(result)[0].path,
        "/repos/other/selected/issues/42/labels",
      );
    }
  }
});

test("unreadable destination policy prevents readiness writes", async () => {
  for (const options of [
    { destination: { nameWithOwner: "different/repo" } },
    { destination: { defaultBranchRef: null } },
    {
      destination: {
        defaultBranchRef: {
          name: "main",
          target: { __typename: "Tree", oid: policyRevision },
        },
      },
    },
    {
      destination: {
        defaultBranchRef: {
          name: "main",
          target: { __typename: "Commit", oid: "invalid" },
        },
      },
    },
    { policyErrors: true },
    { rulesErrors: true },
    { policyFiles: { commit: null } },
    { policyFiles: { commit: { __typename: "Commit", oid: "c".repeat(40) } } },
    { policyFiles: { rules: undefined } },
    { policyFiles: { rules: { __typename: "Tree" } } },
    ...[401, 403, 503].flatMap((status) => [
      { policyFailure: status },
      { rulesFailure: status },
    ]),
  ]) {
    const result = await exercise({ factory: false, ...options });
    assert.ok(result.error, JSON.stringify(options));
    assert.deepEqual(writes(result), []);
  }
});

test("standard Bot and App reviewers still require the validator's exact approval association", async () => {
  for (const type of ["Bot", "App"]) {
    for (const after of [
      { reviewer: "somebody-else" },
      { revision: `sha256:${"b".repeat(64)}` },
      { reviewEventId: "999", observedEventId: "300" },
      { label: "state:owner" },
      {
        status: "awaiting-review",
        observedEventId: "300",
        rejectionReason: "Not authorized for readiness.",
      },
      {
        status: "awaiting-review",
        observedEventId: "300",
        rejectionReason: "The brief's author cannot review it.",
      },
    ]) {
      const result = await exercise({
        factory: false,
        actor: { login: "helper[bot]", type },
        after,
      });
      assert.match(
        result.error?.message ?? "",
        /latest readiness application|reviewed revision|Not authorized|author cannot review/,
      );
      assert.equal(writes(result).length, 1);
    }
  }
});

test("standard Bot and App reviewers cannot bypass revision notices or stale parent readiness", async () => {
  for (const type of ["Bot", "App"]) {
    for (const options of [
      { state: { revision: `sha256:${"b".repeat(64)}` } },
      { incomplete: true },
      { labels: [label] },
      { state: null, heading: "No revision notice", missingNotice: true },
    ]) {
      const result = await exercise({
        factory: false,
        actor: { login: "helper[bot]", type },
        ...options,
      });
      assert.ok(result.error);
      assert.deepEqual(writes(result), []);
    }
    const parent = await exercise({
      factory: false,
      actor: { login: "helper[bot]", type },
      parent: true,
      linkTime: time,
      labels: [label],
      events: [event(100)],
      state: {
        status: "approved",
        label,
        reviewer: "maintainer",
        observedEventId: undefined,
        reviewEventId: "100",
      },
    });
    assert.equal(parent.error, undefined);
    assert.deepEqual(
      writes(parent).map(({ method }) => method),
      ["DELETE", "POST"],
    );
  }
});

test("v2 readiness waits for all platform facts to be evaluated before writing readiness", async () => {
  const result = await exercise({
    v2: true,
    staleObservation: true,
    onWait({ phase, requests, waits }) {
      if (waits === 1) {
        assert.equal(phase, "before");
        assert.ok(
          !requests.some(
            (request) =>
              request.method === "POST" && request.path.endsWith("/labels"),
          ),
        );
      }
    },
  });
  assert.equal(result.error, undefined);
  assert.equal(result.code, 0);
  assert.equal(writes(result).length, 1);
});

test("canonical readiness policy ignores conflicting and legacy-only configuration", async () => {
  const legacy = {
    labels: { ready: label },
    modelLabelPrefix: "legacy-model:",
  };
  const result = await exercise({
    configuration: { labels: { ready: label }, modelLabelPrefix: "chosen:" },
    legacyConfiguration: legacy,
    argv: ["42", revision, "chosen:small@high"],
  });
  assert.equal(result.error, undefined);
  assert.ok(result.labels.includes("chosen:small@high"));
  const missing = await exercise({
    configuration: null,
    legacyConfiguration: legacy,
  });
  assert.match(missing.error?.message ?? "", /factory applicability/);
  assert.deepEqual(writes(missing), []);
  const malformed = await exercise({
    policyFiles: {
      configuration: { __typename: "Blob", text: "{", isTruncated: false },
    },
    legacyConfiguration: legacy,
  });
  assert.match(malformed.error?.message ?? "", /factory applicability/);
  assert.deepEqual(writes(malformed), []);
});

// Readiness the validator approved before a requested companion was attached.
const approved = (options = {}) => ({
  labels: [label, model, "factory:failed"],
  events: [event(100, label, options.reviewer ?? "maintainer")],
  ...options,
  state: {
    status: "approved",
    label,
    reviewer: options.reviewer ?? "maintainer",
    observedEventId: undefined,
    reviewEventId: "100",
    ...options.state,
  },
});
const removal = {
  method: "DELETE",
  path: `/repos/owner/repo/issues/42/labels/${encodeURIComponent(label)}`,
  body: null,
};

test("source and installed commands report the current person or factory grant without writes", async (t) => {
  for (const command of await readinessCommands(t)) {
    for (const reviewer of ["other-maintainer", "factory[bot]"]) {
      const result = await exercise(
        approved({ v5: true, reviewer, labels: [label, model, skip.name] }),
        command,
      );
      assert.equal(result.code, 0, result.error?.message);
      assert.deepEqual(writes(result), []);
    }
  }
});

test("a confirmed grant clears only the original triage application", async (t) => {
  for (const command of await readinessCommands(t)) {
    for (const reapply of [false, true]) {
      const world = contractWorld({
        body: ticketBody,
        labels: ["state:triage"],
      });
      const connection = world.connectionAs("maintainer");
      const read = async () =>
        issueContractResult(await connection.issueTracker.comments(42)).state;
      world.label("priority:high", "maintainer");
      assert.deepEqual(await world.deliver(), [0]);
      const initial = await read();
      assert.equal(initial.grant.status, "absent");
      let reapplied = false;
      const pause = async () => {
        if (reapply && !reapplied && world.issue.labels.includes(label)) {
          reapplied = true;
          world.unlabel("state:triage", "maintainer");
          world.label("state:triage", "maintainer");
        }
        await world.pause();
      };
      const result = command(
        ["42", initial.contract.revision],
        connection,
        pause,
        world.now,
      );
      if (reapply) {
        await assert.rejects(result, /Live stops hold readiness: state:triage/);
        assert.ok(world.issue.labels.includes("state:triage"));
      } else {
        assert.equal(await result, 0);
        const final = await read();
        assert.equal(final.grant.grantor, "maintainer");
        assert.deepEqual(final.observedStops, []);
        assert.deepEqual(world.issue.labels, ["priority:high", label]);
      }
      assert.equal((await read()).grant.status, "current");
      assert.ok(world.issue.labels.includes(label));
    }
  }
});

test("parent renewal answers only the triage application first observed", async (t) => {
  const triage = "state:triage";
  const cases = [
    { name: "reapplied during repeated grant confirmation", lateLinks: 2 },
    { name: "applied during renewal after starting absent", absent: true },
    {
      name: "reapplied while withdrawing a stale grant",
      alreadyGranted: true,
      lateLinks: 0,
    },
    {
      name: "unchanged through repeated renewal",
      lateLinks: 2,
      unchanged: true,
    },
  ];
  const commands = await readinessCommands(t);
  for (const [index, command] of commands.entries()) {
    for (const {
      name,
      absent,
      alreadyGranted,
      lateLinks = 1,
      unchanged,
    } of cases) {
      await t.test(
        `${index === 0 ? "source" : "installed"}: ${name}`,
        async () => {
          const world = contractWorld({
            body: ticketBody,
            labels: absent ? [] : [triage],
          });
          const connection = world.connectionAs("maintainer");
          const tracker = connection.issueTracker;
          const read = async () =>
            issueContractResult(await tracker.comments(42)).state;
          world.label("priority:high", "maintainer");
          assert.deepEqual(await world.deliver(), [0]);
          const { contract } = await read();
          if (alreadyGranted) {
            world.wait();
            world.label(label, "maintainer");
            assert.deepEqual(await world.deliver(), [0]);
            assert.equal((await read()).grant.status, "current");
          }
          world.linkSubIssue(43);

          let links = 0;
          let laterApplication;
          const pause = async () => {
            const readyEvent = world.pending.find(
              ({ label: name }) => name === label,
            );
            const duringConfirmation =
              readyEvent?.kind === "labeled" && links < lateLinks;
            if (duringConfirmation) {
              world.linkSubIssue(44 + links);
              links++;
            }
            if (
              !unchanged &&
              !laterApplication &&
              (duringConfirmation || readyEvent?.kind === "unlabeled")
            ) {
              world.unlabel(triage, "maintainer");
              world.label(triage, "maintainer");
              laterApplication = (await tracker.labelChanges(42)).findLast(
                ({ label }) => label === triage,
              );
            }
            await world.pause();
          };
          const result = command(
            ["42", contract.revision],
            connection,
            pause,
            world.now,
          );
          if (unchanged) {
            assert.equal(await result, 0);
          } else {
            await assert.rejects(
              result,
              /Live stops hold readiness: state:triage/,
            );
            assert.ok(laterApplication);
            assert.deepEqual(
              (await tracker.labelChanges(42)).findLast(
                ({ label }) => label === triage,
              ),
              laterApplication,
            );
          }
          const issue = await tracker.issue(42);
          const final = await read();
          assert.equal(issue.labels.includes(triage), !unchanged);
          assert.equal(issue.subIssues.length, lateLinks + 1);
          assert.equal(final.grant.status, "current");
          assert.ok(
            Date.parse(final.grant.application.at) > Date.parse(issue.linkTime),
          );
        },
      );
    }
  }
});

test("live stops hold a current grant and an answered stop needs no grant write", async (t) => {
  for (const command of await readinessCommands(t)) {
    const stops = [
      "state:triage",
      "state:owner",
      "state:grill",
      "state:reporter",
      "state:carried",
      "wontfix",
    ];
    const args = { v5: true, argv: ["42", revision] };
    const held = await exercise(
      approved({ ...args, labels: [label, model, ...stops] }),
      command,
    );
    assert.match(
      held.error?.message ?? "",
      /approved at .*Live stops hold readiness/,
    );
    for (const stop of stops) assert.ok(held.error.message.includes(stop));
    assert.deepEqual(writes(held), []);
    const answered = await exercise(
      approved({ ...args, observedStops: stops }),
      command,
    );
    assert.equal(answered.code, 0, answered.error?.message);
    assert.deepEqual(writes(answered), []);
  }
});

test("a withdrawn grant requires a new application and successful grants clear triage", async (t) => {
  for (const command of await readinessCommands(t)) {
    for (const reviewer of [
      { login: "maintainer", type: "User" },
      { login: "factory[bot]", type: "Bot" },
    ]) {
      const options = {
        v5: true,
        actor: reviewer,
        factory: false,
        labels: ["state:triage"],
        events: [event(100), event(200, label, reviewer.login, "unlabeled")],
        state: {
          grantStatus: "withdrawn",
          observedEventId: "200",
          reviewEventId: "100",
          rejectionReason: "Readiness was removed.",
        },
        argv: ["42", revision],
        now: time,
      };
      const applied = await exercise(options, command);
      assert.equal(applied.code, 0, applied.error?.message);
      assert.deepEqual(applied.labels, [label]);
      assert.deepEqual(
        writes(applied).map(({ method, path }) => [
          method,
          path.split("/").at(-1),
        ]),
        [
          ["POST", "labels"],
          ["DELETE", "state%3Atriage"],
        ],
      );
      const refusal = await exercise(
        {
          ...options,
          after: {
            grantStatus: "refused",
            rejectionReason: "The validator refused this grant.",
          },
        },
        command,
      );
      assert.match(
        refusal.error?.message ?? "",
        /The validator refused this grant/,
      );
      assert.ok(refusal.labels.includes("state:triage"));
      assert.deepEqual(
        writes(refusal).map(({ method }) => method),
        ["POST"],
      );
    }
  }
});

test("a newly granted revision still reports any remaining live stop", async () => {
  const result = await exercise({
    v5: true,
    labels: ["state:triage", "state:owner"],
  });
  assert.match(
    result.error?.message ?? "",
    /Live stops hold readiness: state:owner/,
  );
  assert.ok(result.labels.includes(label));
  assert.ok(!result.labels.includes("state:triage"));
});

test("the v5 reader waits for a new observation before reporting a grant", async (t) => {
  for (const command of await readinessCommands(t)) {
    /** @type {Record<string, any>} */
    const options = approved({
      v5: true,
      argv: ["42", revision],
      staleObservation: true,
      verdictObservationEdit: { id: "EDIT_BODY_1", editedAt: time },
      onWait({ waits }) {
        if (waits === 2) options.verdictObservationEdit = undefined;
      },
    });
    const result = await exercise(options, command);
    assert.equal(result.code, 0, result.error?.message);
    assert.equal(result.waits, 2);
    assert.deepEqual(writes(result), []);
  }
});

test("source and installed readiness commands hold invalid grants until a valid reevaluation", async (t) => {
  /** @type {[string, RegExp | null][]} */
  const cases = [
    ["person grant", null],
    [
      "relationship-only invalid keeps grant",
      /Incomplete contract.*last validator verdict records a current readiness grant/,
    ],
    [
      "repeated invalid evaluation keeps grant",
      /Incomplete contract.*last validator verdict records a current readiness grant/,
    ],
    ["restored valid contract keeps grant", null],
    ["edit during structural invalidity", /^Incomplete contract\.\n/],
    [
      "valid restoration after invalid edit never revives grant",
      /The selected source changed/,
    ],
    [
      "deletion during structural invalidity",
      /does not report a complete contract/,
    ],
    ["withdrawal during structural invalidity", /^Incomplete contract\.\n/],
  ];
  for (const command of await readinessCommands(t)) {
    for (const [name, expected] of cases) {
      const example = examples.find((example) => example.name === name);
      const { contract, grant } = JSON.parse(
        example.line.slice("<!-- repo-canon:issue-contract-state ".length, -4),
      );
      const { facts } = example.live;
      const applied = grant.application;
      const events = [
        event(Number(applied.id), label, applied.actor, "labeled", applied.at),
      ];
      if (grant.status === "withdrawn")
        events.push(
          event(
            Number(grant.endedBy.id),
            label,
            applied.actor,
            "unlabeled",
            grant.endedBy.at,
          ),
        );
      const result = await exercise(
        {
          factory: false,
          body: facts.body,
          bodyEdit: facts.bodyEdit,
          labels: facts.labels,
          events,
          stateLine: example.line,
          argv: ["42", contract.revision ?? grant.revision],
        },
        command,
      );
      if (expected) assert.match(result.error?.message ?? "", expected, name);
      else assert.equal(result.code, 0, result.error?.message);
      assert.deepEqual(writes(result), [], name);
      assert.equal(result.waits, 0, name);
    }
  }
});

test("source and standalone commands reject a schema-invalid v5 verdict before writing readiness", async (t) => {
  for (const command of await readinessCommands(t)) {
    const options = {
      v5: true,
      observedStops: ["state:ready"],
      argv: ["42", revision],
      factory: false,
    };
    for (const input of [options, approved(options)]) {
      const result = await exercise(input, command);
      assert.match(result.error?.message ?? "", /contract result.*malformed/);
      assert.deepEqual(writes(result), []);
    }
  }
});

test("source and installed commands refuse an untrusted, stale or mismatched verdict without writes", async (t) => {
  /** @type {[Record<string, any>, RegExp][]} */
  const cases = [
    [
      { labels: [label, "model:other"], argv: ["42", revision, model] },
      /exactly one model:/,
    ],
    [
      { labels: [label], argv: ["42", revision, skip.name] },
      /exactly one model:/,
    ],
    [{ closed: true }, /open issue/],
    [{ state: { revision: `sha256:${"b".repeat(64)}` } }, /reviewed revision/],
    [{ missingNotice: true }, /notice is missing/],
    [{ resultAuthor: "untrusted[bot]" }, /notice is missing/],
    [{ grant: { status: "unrecognized" } }, /contract result.*malformed/],
    [
      { grant: { revision: `sha256:${"f".repeat(64)}` } },
      /contract result.*malformed/,
    ],
    [
      { verdictSourceEdit: { id: "EDIT_BODY_1", editedAt: time } },
      /differs from the live source edit/,
    ],
    [
      {
        state: {
          grantStatus: "stale",
          rejectionReason: "The selected source changed.",
        },
      },
      /The selected source changed\.\s+Remove the existing state:ready label/,
    ],
    [
      { events: [event(100), event(200)], state: { observedEventId: "200" } },
      /does not match the latest readiness application/,
    ],
  ];
  for (const command of await readinessCommands(t)) {
    for (const [options, expected] of cases) {
      const result = await exercise(
        approved({ v5: true, argv: ["42", revision], ...options }),
        command,
      );
      assert.match(result.error?.message ?? "", expected);
      assert.deepEqual(writes(result), []);
    }
  }
});

test("source and installed commands attach a missing skip companion without withdrawing the grant", async (t) => {
  for (const command of await readinessCommands(t)) {
    for (const repositoryLabels of [
      undefined,
      [{ name: model, color: "abcdef", description: "Model" }],
    ]) {
      const result = await exercise(
        approved({ v5: true, repositoryLabels }),
        command,
      );
      assert.equal(result.code, 0, result.error?.message);
      assert.deepEqual(writes(result), [
        ...(repositoryLabels
          ? [{ method: "POST", path: "/repos/owner/repo/labels", body: skip }]
          : []),
        {
          method: "POST",
          path: "/repos/owner/repo/issues/42/labels",
          body: { labels: [skip.name] },
        },
      ]);
      assert.deepEqual(
        result.labels.toSorted(),
        ["factory:failed", skip.name, model, label].toSorted(),
      );
    }
  }
});

test("source and installed commands add and provision a missing model without withdrawing the grant", async (t) => {
  for (const command of await readinessCommands(t)) {
    const result = await exercise(
      approved({
        v5: true,
        labels: [label],
        repositoryLabels: [],
        argv: ["42", revision, model],
      }),
      command,
    );
    assert.equal(result.code, 0, result.error?.message);
    assert.deepEqual(writes(result), [
      {
        method: "POST",
        path: "/repos/owner/repo/labels",
        body: {
          name: model,
          color: "5319e7",
          description: "Factory model: gpt-6.1-sol@high",
        },
      },
      {
        method: "POST",
        path: "/repos/owner/repo/issues/42/labels",
        body: { labels: [model] },
      },
    ]);
  }
});

test("source and installed commands keep approved readiness when a companion cannot be attached", async (t) => {
  for (const command of await readinessCommands(t)) {
    for (const failure of [403, 422, 503]) {
      for (const options of [
        { labelFailure: failure },
        { createFailure: failure },
        { addFailure: failure },
      ]) {
        const result = await exercise(
          approved({ repositoryLabels: [], ...options }),
          command,
        );
        assert.ok(result.error);
        assert.equal(result.code, undefined);
        assert.ok(result.labels.includes(label));
        assert.equal(
          result.requests.some(({ method }) => method === "DELETE"),
          false,
        );
      }
    }
  }
});

test("source and installed commands keep current readiness whose footprint a new grant would refuse", async (t) => {
  for (const command of await readinessCommands(t)) {
    const result = await exercise(
      approved({
        v5: true,
        argv: ["42", revision],
        body: "Intake\n\nSupersedes: none\nAdds: a\nDeletes: `now.md` prose",
        state: { kind: "implementation ticket" },
      }),
      command,
    );
    assert.equal(result.code, 0, result.error?.message);
    assert.deepEqual(writes(result), []);
    assert.ok(result.labels.includes(label));
  }
});

test("source and installed commands never renew a parent whose removal changes the contract", async (t) => {
  for (const command of await readinessCommands(t)) {
    const result = await exercise(
      approved({
        v5: true,
        parent: true,
        linkTime: time,
        afterRemoval: { revision: `sha256:${"b".repeat(64)}` },
      }),
      command,
    );
    assert.match(result.error?.message ?? "", /reviewed revision/);
    assert.deepEqual(writes(result), [removal]);
  }
});

test("readiness accepts the runner's result when the repository variable names it", async () => {
  for (const runnerAccount of [
    "Contract-Runner[bot]",
    " contract-runner[bot] ",
    "contract-runner[bot]\n",
  ]) {
    const result = await exercise({
      runnerAccount,
      resultAuthor: "contract-runner[bot]",
      v2: true,
      events: [event(100, label, "contract-runner[bot]", "unlabeled")],
    });
    assert.equal(result.code, 0, result.error?.message);
    assert.equal(result.error, undefined);
  }
});

for (const variableFailure of [404, 403, 410, 500]) {
  test(`variable response ${variableFailure} retains Actions trust and refuses runner results`, async () => {
    const accepted = await exercise({ variableFailure, v2: true });
    assert.equal(accepted.code, 0, accepted.error?.message);
    const refused = await exercise({
      variableFailure,
      resultAuthor: "contract-runner[bot]",
    });
    assert.equal(writes(refused).length, 0);
    assert.match(refused.error.message, /notice is missing/);
    if (variableFailure !== 404)
      assert.match(refused.error.message, /Variables: read/);
  });
}

test("a blank runner variable retains Actions trust without blaming the credential", async () => {
  const refused = await exercise({
    runnerAccount: " ",
    resultAuthor: "contract-runner[bot]",
  });
  assert.equal(writes(refused).length, 0);
  assert.match(refused.error.message, /names no account login/);
  assert.doesNotMatch(refused.error.message, /Variables: read/);
});

test("a refusal after a parent's re-entry names the failed variable read once", async () => {
  // The link follows this account's application, so readiness re-enters.
  const link = "2026-10-25T12:00:04Z";
  const options = {
    variableFailure: 403,
    parent: true,
    linkTime: link,
    after: {},
    onWait({ phase, events }) {
      if (phase !== "removed" || options.linkTime !== link) return;
      // The fixture reuses its own event's ID; keep the first one distinct.
      events.find(({ id }) => id === 300).id = 299;
      options.linkTime = "2026-10-25T12:00:02Z";
      options.after = { rejectionReason: "Not authorized for readiness." };
    },
  };
  const result = await exercise(options);
  assert.match(result.error?.message ?? "", /Not authorized for readiness/);
  assert.equal(result.error.message.match(/Variables: read/g)?.length, 1);
});

test("source and installed commands recheck a specification after a late sub-issue link", async (t) => {
  for (const command of await readinessCommands(t)) {
    const lateLink = "2026-10-25T12:00:04Z";
    const options = {
      body: "### Problem Statement\nGroup work.\n### Solution\nDeliver tickets.\n\nSupersedes: none\nAdds: none\nDeletes: none",
      parent: true,
      linkTime: time,
      onWait({ phase, events }) {
        if (phase === "applied") {
          if (options.linkTime === time) options.linkTime = lateLink;
          else events.at(-1).created_at = "2026-10-25T12:00:07Z";
        }
        if (phase === "removed") {
          // Keep the first application distinct from the fixture's next one.
          events.find(({ id }) => id === 300).id = 299;
          events.at(-1).created_at = "2026-10-25T12:00:06Z";
        }
      },
    };
    const result = await exercise(options, command);
    assert.equal(result.code, 0, result.error?.message);
    assert.deepEqual(
      writes(result).map(({ method }) => method),
      ["POST", "DELETE", "POST"],
    );
    assert.equal(
      result.requests.filter(({ body }) =>
        body?.query?.includes("query SpecificationChildren("),
      ).length,
      3,
    );
  }
});

for (const resultAuthor of [
  "github-actions[bot]",
  "contract-runner2[bot]",
  "contract-runner",
]) {
  test(`configured runner trust ignores a result by ${resultAuthor}`, async () => {
    const result = await exercise({
      runnerAccount: " Contract-Runner[bot]\n",
      resultAuthor,
    });
    assert.match(result.error.message, /notice is missing/);
    assert.equal(writes(result).length, 0);
  });
}
