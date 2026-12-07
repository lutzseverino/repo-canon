// One interpretation of execution decisions for status, hand briefs and factory
// release. The workbench owns lane values and identities; the standard owns this
// check. Seam (deferred): admission interpretation; consumers: 2 (brief and
// factory handoff); keep local, no scheduler or host-capacity policy.
import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

const executionStages = new Set([
  "Implement",
  "Review",
  "Merge",
  "Release",
  "Live acceptance",
  "Close",
]);
export const isExecutionStage = (stage) => executionStages.has(stage);
const states = new Set(["proposed", "queued", "executing", "finished"]);
const datedSource = (value) =>
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value?.date) &&
  Number.isFinite(Date.parse(value.date)) &&
  typeof value.source === "string" &&
  value.source.trim().length > 0;
const normalizedTarget = (target) => {
  const match =
    /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/([1-9]\d*)$/.exec(
      target,
    );
  if (match) return `${match[1]}#${match[2]}`.toLowerCase();
  return /^[\w.-]+\/[\w.-]+#[1-9]\d*$/.test(target)
    ? target.toLowerCase()
    : target;
};

// Locate the root by its index rather than assuming plans have one path segment.
export const workbenchOf = (plan) => {
  for (let directory = resolve(plan); ; directory = dirname(directory)) {
    try {
      readFileSync(resolve(directory, "index.md"));
      return directory;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (dirname(directory) === directory)
      throw new Error("admission: no workbench index.md above --plan");
  }
};

export const readExecution = (workbench) => {
  const index = readFileSync(resolve(workbench, "index.md"), "utf8");
  const section = index
    .split(/^## /m)
    .filter((part) => /^Execution\s*\r?\n/.test(part));
  if (!section.length) return null;
  if (section.length !== 1)
    throw new Error("admission: duplicate Execution sections");
  const block = /^Execution\s*\r?\n\s*```json\r?\n([\s\S]*?)\r?\n```\s*$/.exec(
    section[0],
  );
  if (!block) throw new Error("admission: Execution needs one JSON block");
  const policy = JSON.parse(block[1]);
  if (
    policy?.version !== 1 ||
    !datedSource(policy) ||
    !Array.isArray(policy.lanes) ||
    !policy.plans ||
    Array.isArray(policy.plans) ||
    typeof policy.plans !== "object" ||
    !Array.isArray(policy.exceptions)
  )
    throw new Error(
      "admission: invalid execution decision, version, date or source",
    );
  const laneNames = new Set();
  const assigned = new Set();
  for (const lane of policy.lanes) {
    if (
      typeof lane.name !== "string" ||
      !lane.name.trim() ||
      laneNames.has(lane.name) ||
      !Number.isSafeInteger(lane.limit) ||
      lane.limit < 1 ||
      !Array.isArray(lane.order)
    )
      throw new Error(
        "admission: each lane needs a unique name, positive integer limit and ordered plans",
      );
    laneNames.add(lane.name);
    for (const name of lane.order) {
      if (
        typeof name !== "string" ||
        !name ||
        assigned.has(name) ||
        !Object.hasOwn(policy.plans, name)
      )
        throw new Error(
          "admission: every ordered plan must be recorded in exactly one lane",
        );
      assigned.add(name);
    }
  }
  for (const [name, state] of Object.entries(policy.plans))
    if (!assigned.has(name) || !states.has(state))
      throw new Error(`admission: invalid state or missing lane for ${name}`);
  const activeSection = index
    .split(/^## /m)
    .find((part) => /^Active\s*\r?\n/.test(part));
  if (!activeSection) throw new Error("admission: missing Active section");
  const active = [...activeSection.matchAll(/^[-*] +`([^`]+)`/gm)].map(
    (match) => match[1].replace(/\/+$/, ""),
  );
  for (const name of active)
    if (!Object.hasOwn(policy.plans, name))
      throw new Error(`admission: active plan ${name} has no execution state`);
  for (const [name, state] of Object.entries(policy.plans))
    if (state !== "finished" && !active.includes(name))
      throw new Error(`admission: ${name} is not an active plan`);
  for (const exception of policy.exceptions)
    if (
      !datedSource(exception) ||
      !Object.hasOwn(policy.plans, exception.plan) ||
      !executionStages.has(exception.stage) ||
      ![exception.row, exception.target].every(
        (value) => typeof value === "string" && value.trim(),
      )
    )
      throw new Error(
        "admission: each owner exception needs a plan, execution stage, target, row, date and source",
      );
  return policy;
};

export const checkAdmission = ({ stage, target, plan, row }) => {
  if (!isExecutionStage(stage))
    return {
      allowed: true,
      reason: "contract preparation; no execution slot reserved",
    };
  const workbench = workbenchOf(plan);
  const policy = readExecution(workbench);
  if (!policy)
    throw new Error("admission: missing Execution decision in index.md");
  const name = relative(workbench, resolve(plan));
  const state = policy.plans[name];
  if (!state) throw new Error(`admission: ${name} has no execution state`);
  const lane = policy.lanes.find((candidate) => candidate.order.includes(name));
  const decision = {
    plan: name,
    stage,
    target,
    row,
    state,
    lane: lane.name,
    date: policy.date,
    source: policy.source,
  };
  const requestedTarget = normalizedTarget(target);
  let exception;
  for (const entry of policy.exceptions) {
    if (
      entry.plan === name &&
      entry.row === row &&
      entry.stage === stage &&
      normalizedTarget(entry.target) === requestedTarget &&
      (!exception || Date.parse(entry.date) > Date.parse(exception.date))
    )
      exception = entry;
  }
  if (exception && state !== "finished")
    return {
      ...decision,
      allowed: true,
      exception,
      reason: "dated owner exception for this execution only",
    };
  const approval = /^\*\*Approval:\*\*[ \t]*(.+)$/m.exec(
    readFileSync(resolve(plan, "plan.md"), "utf8"),
  )?.[1];
  if (!/^\d{4}-\d{2}-\d{2}(?:T\S+)?[, ]+\S/.test(approval ?? ""))
    throw new Error(
      `admission: ${name} needs dated plan approval; expedited work needs its dated scoped exception`,
    );
  const occupied = lane.order.filter(
    (other) => policy.plans[other] === "executing",
  );
  const earlier = lane.order
    .slice(0, lane.order.indexOf(name))
    .filter(
      (other) => !["executing", "finished"].includes(policy.plans[other]),
    );
  if (occupied.length > lane.limit)
    return {
      ...decision,
      allowed: false,
      eligible: false,
      reason: `lane limit ${lane.limit} exceeded: ${occupied.join(", ")}`,
    };
  if (earlier.length)
    return {
      ...decision,
      allowed: false,
      eligible: false,
      reason: `lane order waits for ${earlier.join(", ")}`,
    };
  if (state === "executing")
    return {
      ...decision,
      allowed: true,
      reason: "recorded execution fits lane order and limit",
    };
  const eligible = state === "queued" && occupied.length < lane.limit;
  return {
    ...decision,
    allowed: false,
    eligible,
    reason: eligible
      ? "queued; record executing under this decision before handoff"
      : `not admitted; lane occupied by ${occupied.join(", ") || "no executing plan"}; state ${state}`,
  };
};
