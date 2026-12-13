#!/usr/bin/env node

// The orchestrating agent's workbench commands. Run with --help for usage.
// Durations are required positive finite caller choices, without defaults.
// Status and wait save observed facts in the workbench's Git directory; wait compares
// against them. Local plan-log edits and writes attributed to the armed wait's
// owner reload watches. Other record changes wake it.
// Brief checks tracker targets live, then writes and prints a new launch brief.
// Exit 0: command succeeded. Re-arm wait after a change, finished report or
// maximum duration. Exit 1: usage, refusal, read, launch or platform error.
// Tracker requests and upstream fetches retain their 45-second timeout.
// One command queues all tracker HTTP exchanges at 8 in flight; queue time
// does not consume the request timeout. Wait persists its tracker poll cadence
// across re-arms; status reads fresh without moving that cadence.
// Rate limits print `rate limited until <retryAt>` or `rate limited` and persist
// a cooldown apart from saved facts. Wait keeps watching local records during
// cooldown, using one interval after a refusal without retryAt.
import { execFile, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { text } from "node:stream/consumers";
import { isDeepStrictEqual, promisify } from "node:util";
import { runtimeModule } from "./runtime/runtime-module.mjs";
import { checkAdmission, readExecution, workbenchOf } from "./admission.mjs";

const { connectionFor, executedAsScript, pinnedFiles, requestTimeoutMs } =
  /** @type {typeof import("../babysit/platform.mjs")} */ (
    await import(runtimeModule(".agents/skills/babysit/platform.mjs"))
  );
const { markdownInlineText, markdownTokenSpans } =
  /** @type {typeof import("../../../operations/lib/rendered-markdown.mjs")} */ (
    await import(runtimeModule("operations/lib/rendered-markdown.mjs"))
  );

class UsageError extends Error {}
class TrackerPaused extends Error {
  name = "TrackerPaused";
}

// Seam (deferred): tracker batching and transport concurrency; consumers: 1; extract at 3
// Slots cover the response body too. Let each completed exchange be classified
// before dispatching queued work: Postern handles HTTP errors and the tracker
// adapter handles GraphQL envelopes, sharing the same rate-limit refusal.
const trackerReader = (connect, transport, now) => {
  const pending = [];
  const connections = new Map();
  let active = 0;
  let refusal;
  const dispatch = () => {
    while (pending.length && active < 8) {
      const { input, options, resolve, reject } = pending.shift();
      if (refusal) {
        reject(new TrackerPaused("Tracker reads paused by rate limit"));
        continue;
      }
      active += 1;
      const exchange = async () => {
        try {
          const response = await transport(input, {
            ...options,
            signal: AbortSignal.timeout(requestTimeoutMs),
          });
          const body = await response.text();
          resolve({
            status: response.status,
            headers: response.headers,
            text: async () => body,
          });
        } catch (error) {
          reject(error);
        } finally {
          setImmediate(() => {
            active -= 1;
            dispatch();
          });
        }
      };
      void exchange();
    }
  };
  const fetch = (input, options) =>
    new Promise((resolve, reject) => {
      pending.push({ input, options, resolve, reject });
      dispatch();
    });
  const connectionOf = (repository) => {
    const key = repository.toLowerCase();
    if (!connections.has(key))
      connections.set(key, connect(repository, { fetch }));
    return connections.get(key);
  };
  const paused = (error) =>
    error?.name === "TrackerPaused" || (error?.cause && paused(error.cause));
  const refused = (error) => {
    if (error.reason !== "rateLimited") return;
    refusal = mergeSchedule(
      { cooldown: refusal },
      { cooldown: { observedAt: now(), ...(error.retryAt ? { retryAt: error.retryAt } : {}) } },
    ).cooldown;
  };
  return async (items, cooldown, saved = {}, classify = false) => {
    // Every pass settles before another starts; slots released on the next
    // event-loop turn are still counted across pass boundaries.
    refusal = cooldown;
    const reads = Array.from({ length: items.length });
    const repositories = new Map();
    for (const item of items) {
      const key = item.repository.toLowerCase();
      if (!repositories.has(key)) repositories.set(key, []);
      repositories.get(key).push(item);
    }
    const batches = [...repositories.values()].flatMap((group) =>
      Array.from({ length: Math.ceil(group.length / trackerBatchSize) }, (_, index) => group.slice(index * trackerBatchSize, (index + 1) * trackerBatchSize)),
    );
    await Promise.all(batches.map(async (batch) => {
      let result;
      try {
        result = refusal ? batch.map(() => ({ cooldown: refusal })) : await readTrackerBatch(batch, connectionOf(batch[0].repository), saved, refused, now);
      } catch (error) {
        result = batch.map(() => error.reason === "rateLimited" || paused(error) ? { cooldown: refusal } : { error });
      }
      batch.forEach((item, index) => { reads[items.indexOf(item)] = result[index]; });
    }));
    if (classify) {
      const accounts = new Map();
      await Promise.all(reads.map(async (read, index) => {
        if (read.facts?.state !== "open") return;
        read.placement = place(read.facts);
        if (read.placement[1] !== "pickup") return;
        const item = items[index];
        try {
          await verifyPickup(connectionOf(item.repository), item.number, read.facts, accounts);
        } catch (error) {
          refused(error);
          if (error.reason === "rateLimited" || paused(error)) read.cooldown = refusal;
          else read.placement = ["mine", `state:ready · ${error.message}`];
        }
      }));
    }
    return { reads, cooldown: refusal };
  };
};

const cooldownUntil = (cooldown, interval) => Math.max(
  cooldown?.retryAt ? Date.parse(cooldown.retryAt) : 0,
  cooldown && interval !== undefined
    ? (cooldown.intervalAt ?? (cooldown.retryAt ? -Infinity : cooldown.observedAt)) + interval
    : 0,
);
const rateLimitLine = (item, cooldown, now) => {
  // An expired timestamp does not describe a later untimestamped refusal.
  const retryAt = cooldown.intervalAt !== undefined && Date.parse(cooldown.retryAt) <= now
    ? undefined
    : cooldown.retryAt;
  return `${retryAt ? `rate limited until ${retryAt}` : "rate limited"}: ${link(item)} · ${item.rows.join(", ")}`;
};

const usage = `usage: workbench.mjs status <workbench> --stale-after <seconds> --stages <rules file>
       workbench.mjs brief <stage> <target> --plan <plan directory> --row <row> --stages <rules file> --invocation <format> [--skill <name>] --model <model>@<effort> --reason <one line> < <context>
       workbench.mjs launch <stage> <target> --plan <plan directory> --row <row> --stages <rules file> --invocation <format> [--skill <name>] (--launcher <executable> | --check-only) < <prompt>
       workbench.mjs admission <stage> <target> --plan <plan directory> --row <row> --stages <rules file>
       workbench.mjs wait <workbench> --interval <seconds> --max-duration <seconds>
       workbench.mjs wait-token <workbench>
       workbench.mjs write <workbench> <record> < <new content>
       workbench.mjs archive-inbox <workbench>
       workbench.mjs append-log <workbench> <plan> < <event content>`;
const handoffOptions = ["plan", "row", "stages", "invocation"];
const commands = {
  admission: { positional: ["stage", "target"], options: ["plan", "row", "stages"] },
  "append-log": { positional: ["workbench", "plan"], options: [] },
  "archive-inbox": { positional: ["workbench"], options: [] },
  status: { positional: ["workbench"], options: ["stale-after", "stages"] },
  brief: {
    positional: ["stage", "target"],
    options: [...handoffOptions, "model", "reason"],
    optional: ["skill"],
  },
  launch: {
    positional: ["stage", "target"],
    options: handoffOptions,
    optional: ["skill", "launcher"],
    switches: ["check-only"],
  },
  wait: { positional: ["workbench"], options: ["interval", "max-duration"] },
  "wait-token": { positional: ["workbench"], options: [] },
  write: { positional: ["workbench", "record"], options: [] },
};

// Durations are seconds; stage rules and brief options are text.
const optionValue = (command, argument, value) => {
  if (["brief", "launch", "admission"].includes(command) || argument === "--stages") {
    if (!value.trim()) throw new UsageError(`${argument} needs a value`);
    return value;
  }
  const seconds = value.trim() === "" ? NaN : Number(value);
  if (!(seconds > 0) || !Number.isFinite(seconds * 1000))
    throw new UsageError(
      `${argument} must be a finite positive number of seconds with finite milliseconds`,
    );
  return seconds;
};

const parseArguments = (argv) => {
  const [command, ...rest] = argv;
  if (!Object.hasOwn(commands, command)) throw new UsageError(usage);
  const { positional, options: names, optional = [], switches = [] } = commands[command];
  const options = { command };
  const given = [];
  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index];
    const flag = /^--(.+)$/.exec(argument)?.[1];
    if (!flag) {
      if (given.length === positional.length)
        throw new UsageError(`unexpected argument ${argument}; ${usage}`);
      given.push(argument);
      continue;
    }
    const isSwitch = switches.includes(flag);
    if (!names.includes(flag) && !optional.includes(flag) && !isSwitch)
      throw new UsageError(`unrecognized option ${argument}; ${usage}`);
    if (Object.hasOwn(options, flag))
      throw new UsageError(`${argument} is given more than once`);
    if (isSwitch) {
      options[flag] = true;
      continue;
    }
    const value = rest[(index += 1)];
    if (value === undefined) throw new UsageError(`${argument} needs a value`);
    options[flag] = optionValue(command, argument, value);
  }
  if (options["check-only"] && options.launcher)
    throw new UsageError("--check-only cannot be combined with --launcher");
  const required = command === "launch" && !options["check-only"]
    ? [...names, "launcher"]
    : names;
  const missing = required
    .filter((flag) => !Object.hasOwn(options, flag))
    .map((flag) => `--${flag} is required`);
  for (const name of positional.slice(given.length).reverse())
    missing.unshift(
      `${name === "workbench" ? "the workbench directory" : `<${name}>`} is required`,
    );
  if (missing.length) throw new UsageError(`${missing.join("; ")}; ${usage}`);
  for (const [index, name] of positional.entries()) options[name] = given[index];
  if (options.workbench) options.workbench = resolve(options.workbench);
  return options;
};

// Each level-two section's lines by heading, ignoring headings in fences.
const sections = (text) => {
  const found = new Map();
  let lines;
  let fenced = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const heading = !fenced && /^## (.+?)\s*$/.exec(line)?.[1];
    if (heading) found.set(heading, (lines = []));
    else lines?.push(line);
  }
  return found;
};

const cells = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());

const plain = (text) =>
  text
    .replaceAll(/<[^>]*>/g, "")
    .replaceAll(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replaceAll("`", "")
    .trim();

// A heading's rendered text, which GitHub derives its anchor from.
const headingText = (heading) =>
  markdownInlineText(markdownTokenSpans(`### ${heading}`)[0].token.tokens);

// GitHub's heading anchor: lowercase, punctuation dropped, spaces hyphenated.
const anchor = (heading) =>
  heading
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
    .replaceAll(/\s/g, "-");

const trackerPattern =
  /https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/(?:issues|pull)\/([1-9]\d*)\b|(?<![\w./-])([\w.-]+)\/([\w.-]+)#([1-9]\d*)\b/g;
const trackerTarget = (target) => {
  const match = new RegExp(`^(?:${trackerPattern.source})$`).exec(target);
  if (!match) return null;
  const [owner, repository, number] = match[1] ? match.slice(1, 4) : match.slice(4, 7);
  return { repository: `${owner}/${repository}`, number: Number(number), key: `${owner}/${repository}#${number}`.toLowerCase() };
};
const metPattern =
  / met (?:\[[^\]]+\]\([^)\s]+\)|<[^>\s]+>|https?:\/\/\S+)$/;
const ending = /^(?:closed|merged|moved|dropped \(owner\))(?![\w-])/;

const readText = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
};

// Receipts belong to the brief's plan and name the complete resolved report path.
// Seam (deferred): plan-log receipts; consumers: 1 (launch scan); extract at 3.
const receiptPattern =
  /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z[ \t]+)?Consumed:[ \t]+(?:`([^`]+)`|\[[^\]]*\]\(([^)]+)\)|(\S+))/;
const consumed = (log, directory, path) =>
  log.split(/\r?\n/).some((line) => {
    const receipt = receiptPattern.exec(line);
    return receipt && resolve(directory, receipt[1] ?? receipt[2] ?? receipt[3]) === path;
  });

// The report a brief names, relative to the brief's own directory.
const reportOf = (brief) => {
  const named = /^Launch report:[ \t]*(\S.*?)\s*$/m.exec(brief)?.[1];
  if (!named) return null;
  return named.replace(/^\[[^\]]*\]\((.+)\)$/, "$1").replaceAll("`", "");
};

// The workbench's records, their watches and every record status could not
// read. Local item keys are workbench-relative, so saved facts survive a move.
function readRecords(workbench) {
  const records = {
    orchestrator: undefined,
    plans: [],
    rows: [],
    launches: [],
    inbox: [],
    incoming: [],
    unavailable: [],
    watches: [],
  };
  const trackers = new Map();
  const local = (kind, path, extra = {}) => {
    const label = relative(workbench, path) || ".";
    const item = { kind, key: `${kind}:${label}`, path, label, ...extra };
    records.watches.push(item);
    return item;
  };
  const record = (label, read) => {
    try {
      return read();
    } catch (error) {
      records.unavailable.push({ item: label, reason: error.message });
    }
  };
  local("file", join(workbench, "index.md"));
  local("file", join(workbench, "inbox.md"));
  local("dir", join(workbench, "incoming"), { label: "incoming/" });
  const plans =
    record("index.md", () => {
      const text = readText(join(workbench, "index.md"));
      if (text === null) throw new Error("missing");
      records.orchestrator = /^Orchestrator:[ \t]*(\S.*?)\s*$/m.exec(
        text,
      )?.[1];
      const active = sections(text).get("Active");
      if (!active) throw new Error("no Active section");
      return active.flatMap((line) => {
        const name = /^[-*] +`([^`]+)`/.exec(line)?.[1].replace(/\/+$/, "");
        return name ? [name] : [];
      });
    }) ?? [];
  for (const name of plans) {
    const directory = resolve(workbench, name);
    local("file", join(directory, "plan.md"));
    local("file", join(directory, "log.md"), { reloadOnly: true });
    const plan = { name, done: undefined };
    records.plans.push(plan);
    record(`${name}/plan.md`, () => {
      const text = readText(join(directory, "plan.md"));
      if (text === null) throw new Error("missing");
      const lines = text.split(/\r?\n/);
      const start = lines.findIndex((line) =>
        /^\*\*Done means:\*\*\s*$/.test(line),
      );
      const clauses = [];
      for (const line of start < 0 ? [] : lines.slice(start + 1)) {
        if (!line.trim() && !clauses.length) continue;
        const clause = /^\d+\.\s+(.*?)\s*$/.exec(line)?.[1];
        if (clause === undefined) break;
        clauses.push(metPattern.test(clause));
      }
      if (clauses.length) plan.done = clauses;
      const table = (sections(text).get("Tickets") ?? []).filter((line) =>
        line.trim().startsWith("|"),
      );
      const header = table.length ? cells(table[0]) : [];
      const item = header.indexOf("Item");
      const state = header.indexOf("State");
      if (item < 0 || state < 0)
        throw new Error("no Tickets table with Item and State columns");
      for (const line of table.slice(2)) {
        const row = cells(line);
        if (ending.test(row[state] ?? "")) continue;
        const where = `${name}/${plain(row[item] ?? "")}`;
        const keys = new Set();
        for (const match of line.matchAll(trackerPattern)) {
          const { key, repository, number } = trackerTarget(match[0]);
          if (!trackers.has(key)) {
            trackers.set(key, { kind: "tracker", key, repository, number, rows: [] });
            records.watches.push(trackers.get(key));
          }
          if (!keys.has(key)) trackers.get(key).rows.push(where);
          keys.add(key);
        }
        if (keys.size) records.rows.push({ plan: name, where, keys: [...keys] });
      }
      if (!clauses.length) throw new Error("no numbered Done means");
    });
    const entries = new Map();
    local("briefs", directory, { entries });
    record(name, () => {
      const log = readText(join(directory, "log.md")) ?? "";
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
        if (["plan.md", "log.md"].includes(entry.name)) continue;
        const snapshot = readRecord(join(directory, entry.name));
        if (!snapshot) continue;
        const brief = snapshot.body.toString("utf8");
        const named = reportOf(brief);
        if (!named) continue;
        const { digest, revision } = snapshot;
        entries.set(entry.name, { digest, revision });
        const path = resolve(directory, named);
        const known = records.launches.some((launch) => launch.path === path);
        if (known || consumed(log, directory, path)) continue;
        records.launches.push(
          local("launch", path, {
            brief: `${name}/${entry.name}`,
            operation: /^Operation:[ \t]*(.+?)\s*$/m.exec(brief)?.[1],
            target: trackerTarget(/^Target:[ \t]*(.+?)\s*$/m.exec(brief)?.[1] ?? "")?.key,
          }),
        );
      }
    });
  }
  record("inbox.md", () => {
    const text = readText(join(workbench, "inbox.md"));
    if (text === null) throw new Error("missing");
    const open = sections(text).get("Open");
    if (!open) throw new Error("no Open section");
    let entry;
    for (const line of open) {
      const heading = /^### (.+?)\s*$/.exec(line)?.[1];
      if (heading)
        records.inbox.push((entry = { heading, link: `inbox.md#${anchor(headingText(heading))}`, plan: "—", keys: [] }));
      const plan = /^(?:[-*] +)?(?:\*\*)?Plan:(?:\*\*)?[ \t]*(\S.*?)\s*$/.exec(line)?.[1];
      if (entry && plan) entry.plan = plain(plan);
      if (entry)
        for (const match of line.matchAll(trackerPattern))
          entry.keys.push(trackerTarget(match[0]).key);
    }
  });
  record("incoming/", () => {
    records.incoming = incomingNames(join(workbench, "incoming")).map((name) => `incoming/${name}`);
  });
  return records;
}

const isMarkdownName = (name) => name.endsWith(".md");

// Direct regular Markdown files in the incoming directory, in display order.
const incomingNames = (path) => {
  try {
    return readdirSync(path, { withFileTypes: true })
      .filter((entry) => entry.isFile() && isMarkdownName(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
};

// The file's content digest, or null when it does not exist.
const digestOf = (value) => createHash("sha256").update(value).digest("hex");

const fileDigest = (path) => {
  try {
    return digestOf(readFileSync(path));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
};

// Match the exact file the writer published. A rename preserves its inode and
// mtime, and reading through a descriptor keeps the bytes and identity paired.
const readRecord = (path) => {
  let descriptor;
  try {
    descriptor = openSync(path, "r");
    const body = readFileSync(descriptor);
    const { dev, ino, mtimeNs, mode } = fstatSync(descriptor, { bigint: true });
    const digest = digestOf(body);
    return {
      body,
      digest,
      revision: digestOf(`${dev}:${ino}:${mtimeNs}:${digest}`),
      mode: Number(mode & 0o777n),
    };
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
};

// Content digests for the same messages listed by status.
const incomingDigests = (path) => {
  const digests = {};
  for (const name of incomingNames(path)) {
    const digest = fileDigest(join(path, name));
    if (digest !== null) digests[name] = digest;
  }
  return digests;
};

// A report is finished at its exact final line, with or without a newline.
const launchFinished = (path) =>
  readText(path)
    ?.replace(/\r?\n$/, "")
    .split(/\r?\n/)
    .at(-1) === "status: done";

const byId = (entries) => entries.toSorted((a, b) => String(a.id).localeCompare(String(b.id)));

// Settle sibling reads before ending the pass, including when one fails.
/** @param {any[]} reads */
const together = async (reads) => {
  const settled = await Promise.allSettled(reads);
  const failed = settled.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
  return settled.map((result) =>
    result.status === "fulfilled" ? result.value : undefined,
  );
};

// Each batch stays below GitHub's node ceiling even at the nested suite/run
// maximum. These are page sizes, never observation limits.
const trackerBatchSize = 20;
const trackerPageSize = 50;
const trackerFields = {
  labels: "name",
  comments: "databaseId url",
  closedByPullRequestsReferences: `id url state isDraft labels(first:${trackerPageSize}) { nodes { name } pageInfo { hasNextPage endCursor } }`,
  closingIssuesReferences: `id url labels(first:${trackerPageSize}) { nodes { name } pageInfo { hasNextPage endCursor } }`,
  checkRuns: "databaseId name status conclusion",
  checkSuites: `id checkRuns(first:${trackerPageSize},filterBy:{checkType:ALL}) { nodes { databaseId name status conclusion } pageInfo { hasNextPage endCursor } }`,
};
const trackerConnection = (field, after = null) =>
  `${field}(first:${trackerPageSize}${after === null ? "" : `,after:${JSON.stringify(after)}`}${field === "checkRuns" ? ",filterBy:{checkType:ALL}" : ""}${field === "closedByPullRequestsReferences" ? ",includeClosedPrs:true" : ""}) { nodes { ${trackerFields[field]} } pageInfo { hasNextPage endCursor } }`;
const trackerSelection = (details) => `
  __typename
  ... on Issue { id state updatedAt ${details ? `${trackerConnection("labels")} ${trackerConnection("comments")} ${trackerConnection("closedByPullRequestsReferences")}` : ""} }
  ... on PullRequest { id state updatedAt ${details ? `${trackerConnection("labels")} ${trackerConnection("comments")} isDraft ${trackerConnection("closingIssuesReferences")} headRefOid commits(last:1) { nodes { commit { id ${trackerConnection("checkSuites")} status { contexts { id context state } } } } }` : ""} }
`;
const incompleteTracker = (what) => new Error(`GitHub returned incomplete tracker ${what}`);
const trackerText = (value, what) => {
  if (typeof value !== "string" || !value) throw incompleteTracker(what);
  return value;
};
const trackerState = (value) => {
  if (!["OPEN", "CLOSED", "MERGED"].includes(value)) throw incompleteTracker("state");
  return value.toLowerCase();
};
// An aliased query may answer errors scoped to single aliases, such as a
// missing or forbidden number, beside the other aliases' complete data.
const trackerGraphql = async (connection, query, variables, refused, now, aliased = false) => {
  try {
    const { data: result, headers } = await connection.access.request({ path: "/graphql", method: "POST", body: { query, variables } });
    if (!result || (result.errors !== undefined && (!Array.isArray(result.errors) || result.errors.some((error) => !error || typeof error.message !== "string")))) throw incompleteTracker("GraphQL result");
    if (result.errors?.length) {
      const message = result.errors.map(({ message }) => message).join("; ");
      const error = new Error(`GitHub's GraphQL API answered: ${message}`);
      // Raw access requests retain GraphQL envelopes. Classify their errors at
      // this adapter; the existing command queue owns refusal and cooldown.
      const type = result.errors[0].type;
      const rateLimited = result.errors.some(({ type }) => ["RATE_LIMITED", "RATE_LIMIT"].includes(type)) ||
        (!["NOT_FOUND", "FORBIDDEN", "INSUFFICIENT_SCOPES"].includes(type) &&
          (headers["x-ratelimit-remaining"] === "0" || headers["retry-after"] !== undefined || /rate limit/i.test(message)));
      if (rateLimited) {
        Object.assign(error, { reason: "rateLimited" });
        const retry = headers["retry-after"]?.trim();
        const reset = headers["x-ratelimit-reset"]?.trim();
        const date = Date.parse(retry);
        const after = retry === undefined ? NaN : /^\d+$/.test(retry) ? now() + Number(retry) * 1000 : Number.isFinite(date) && new Date(date).toUTCString() === retry ? date : NaN;
        const at = Number.isFinite(after) ? after : headers["x-ratelimit-remaining"] === "0" && /^\d+$/.test(reset ?? "") ? Number(reset) * 1000 : NaN;
        if (Number.isFinite(at) && Math.abs(at) <= 864e13) Object.assign(error, { retryAt: new Date(at).toISOString() });
      }
      const alias = ({ path }) => Array.isArray(path) && path[0] === "repository" && /^item\d+$/.test(path[1]) ? path[1] : undefined;
      if (rateLimited || !aliased || !result.data?.repository || result.errors.some((entry) => alias(entry) === undefined)) throw error;
      const failed = new Map();
      for (const entry of result.errors) failed.set(alias(entry), [...(failed.get(alias(entry)) ?? []), entry.message]);
      return { data: result.data, failed };
    }
    if (!result.data || typeof result.data !== "object") throw incompleteTracker("GraphQL data");
    return { data: result.data, failed: new Map() };
  } catch (error) {
    refused(error);
    throw error;
  }
};

// A repository batch succeeds only after every nested page is complete. A
// failed alias/page never replaces the saved facts with a partial observation.
const readTrackerBatch = async (items, connection, saved, refused, now) => {
  const [owner, name] = items[0].repository.split("/");
  const detailed = (item) => !saved[item.key] || saved[item.key].state === "open";
  const query = `query($owner:String!,$name:String!) { repository(owner:$owner,name:$name) { ${items.map((item, index) => `item${index}:issueOrPullRequest(number:${item.number}) { ${trackerSelection(detailed(item))} }`).join("\n")} } }`;
  const { data, failed } = await trackerGraphql(connection, query, { owner, name }, refused, now, true);
  if (!data.repository) throw incompleteTracker("repository");
  const pages = [];
  const consume = (node, field, type, receive, after = null, cursors = new Set()) => {
    const page = node?.[field];
    if (!Array.isArray(page?.nodes) || page.nodes.some((entry) => !entry) || typeof page.pageInfo?.hasNextPage !== "boolean") throw incompleteTracker(field);
    page.nodes.forEach(receive);
    if (page.pageInfo.hasNextPage) {
      const cursor = trackerText(page.pageInfo.endCursor, `${field} cursor`);
      if (cursor === after || cursors.has(cursor)) throw incompleteTracker(`${field} repeated cursor`);
      cursors.add(cursor);
      pages.push({ id: trackerText(node.id, `${field} node id`), field, type, receive, after: cursor, cursors });
    }
  };
  const delivery = new Map();
  const reads = items.map((item, index) => {
    try {
      if (failed.has(`item${index}`)) throw new Error(`GitHub's GraphQL API answered: ${failed.get(`item${index}`).join("; ")}`);
      const node = data.repository[`item${index}`];
      if (!node || !["Issue", "PullRequest"].includes(node.__typename)) throw incompleteTracker(`${item.repository}#${item.number}`);
      const state = trackerState(node.state);
      const pull = node.__typename === "PullRequest";
      const facts = { ...(saved[item.key] ?? { labels: [], comments: [], linked: [] }), pull, state };
      if (!detailed(item)) return { facts, updatedAt: node.updatedAt, reopened: state === "open" };
      facts.labels = [];
      facts.comments = [];
      facts.linked = [];
      consume(node, "labels", node.__typename, ({ name }) => facts.labels.push(trackerText(name, "label")));
      consume(node, "comments", node.__typename, ({ databaseId, url }) => {
        if (!Number.isSafeInteger(databaseId) || databaseId < 1) throw incompleteTracker("comment id");
        facts.comments.push({ id: databaseId, url: trackerText(url, "comment URL") });
      });
      const related = [];
      const gates = (node, type) => {
        const labels = [];
        consume(node, "labels", type, ({ name }) => labels.push(trackerText(name, "label")));
        return { url: trackerText(node.url, "gate location"), labels };
      };
      const ready = (node) => {
        if (typeof node.isDraft !== "boolean") throw incompleteTracker("draft state");
        return node.state === "OPEN" && !node.isDraft;
      };
      delivery.set(facts, { ready: pull && ready(node), related });
      if (!pull) consume(node, "closedByPullRequestsReferences", "Issue", (node) => {
        facts.linked.push({ url: trackerText(node.url, "closing pull URL"), state: trackerState(node.state) });
        const entry = { ...gates(node, "PullRequest"), ready: ready(node) };
        related.push(entry);
      });
      else {
        consume(node, "closingIssuesReferences", "PullRequest", (node) => related.push(gates(node, "Issue")));
        facts.head = trackerText(node.headRefOid, "pull head");
        facts.checks = { runs: [], statuses: [] };
        const commit = node.commits?.nodes?.[0]?.commit;
        if (!commit) throw incompleteTracker("head commit");
        const run = ({ databaseId, name, status, conclusion }) => {
          if (!Number.isSafeInteger(databaseId) || databaseId < 1) throw incompleteTracker("check id");
          if (conclusion !== null && typeof conclusion !== "string") throw incompleteTracker("check conclusion");
          facts.checks.runs.push({ id: databaseId, name: trackerText(name, "check name"), status: trackerText(status, "check status").toLowerCase(), conclusion: conclusion?.toLowerCase() ?? null });
        };
        consume(commit, "checkSuites", "Commit", (suite) => consume(suite, "checkRuns", "CheckSuite", run));
        if (commit.status !== null) {
          if (!Array.isArray(commit.status?.contexts)) throw incompleteTracker("status contexts");
          facts.checks.statuses = commit.status.contexts.map(({ id, context, state }) => ({ id: trackerText(id, "status id"), context: trackerText(context, "status context"), state: trackerText(state, "status state").toLowerCase() }));
        }
      }
      return { facts, updatedAt: trackerText(node.updatedAt, "updated time") };
    } catch (error) { return { error }; }
  });
  while (pages.length) {
    const batch = pages.splice(0, trackerBatchSize);
    const query = `{ ${batch.map((page, index) => `page${index}:node(id:${JSON.stringify(page.id)}) { ... on ${page.type} { id ${trackerConnection(page.field, page.after)} } }`).join("\n")} }`;
    const { data } = await trackerGraphql(connection, query, {}, refused, now);
    batch.forEach((page, index) => consume(data[`page${index}`], page.field, page.type, page.receive, page.after, page.cursors));
  }
  for (const [index, read] of reads.entries()) {
    if (!read.facts) continue;
    read.facts.labels.sort();
    const deliveryFacts = delivery.get(read.facts);
    if (deliveryFacts) {
      const { ready, related } = deliveryFacts;
      const own = ready || (!read.facts.pull && related.some((entry) => entry.ready));
      read.facts.gates = [
        ...(own ? read.facts.labels.filter((label) => label.startsWith("gate:")).map((label) => `${label} on ${link(items[index], read.facts)}`) : []),
        ...related.filter((entry) => read.facts.pull ? ready : entry.ready).flatMap(({ url, labels }) => labels.filter((label) => label.startsWith("gate:")).map((label) => `${label} on ${url}`)),
      ].sort();
    }
    if (read.facts.checks) {
      read.facts.checks.runs = byId(read.facts.checks.runs);
      read.facts.checks.statuses = byId(read.facts.checks.statuses);
    }
  }
  const reopens = items.filter((_item, index) => reads[index].reopened);
  if (reopens.length) {
    const refresh = await readTrackerBatch(reopens, connection, {}, refused, now);
    reopens.forEach((item, index) => { reads[items.indexOf(item)] = refresh[index]; });
  }
  return reads;
};

const readTracker = async (item, connection, refused = (_error) => {}) => {
  const read = (promise) =>
    promise.catch((error) => {
      refused(error);
      throw error;
    });
  const { data } = await read(
    connection.access.request({
      path: `/repos/${item.repository}/issues/${item.number}`,
    }),
  );
  const pull = data.pull_request !== undefined;
  const [comments, linked] = await together([
    read(connection.issueTracker.comments(item.number)),
    pull ? [] : read(connection.pullRequests.closing(item.number)),
  ]);
  const facts = {
    pull,
    state: pull && data.pull_request.merged_at ? "merged" : data.state,
    labels: data.labels
      .map((label) => (typeof label === "string" ? label : label.name))
      .sort(),
    comments: comments.map(({ id, url }) => ({ id, url })),
    linked: linked.map(({ url, state }) => ({ url, state })),
  };
  if (pull) {
    const { data: detail } = await read(
      connection.access.request({
        path: `/repos/${item.repository}/pulls/${item.number}`,
      }),
    );
    const head = detail.head.sha;
    const [runs, statuses] = await together(
      ["check-runs?filter=all", "status"].map((path) =>
        read(
          connection.access.requestPages({
            path: `/repos/${item.repository}/commits/${head}/${path}`,
          }),
        ),
      ),
    );
    facts.head = head;
    facts.checks = {
      runs: byId(
        runs
          .flatMap((page) => page.data.check_runs)
          .map(({ id, name, status, conclusion }) => ({ id, name, status, conclusion })),
      ),
      statuses: byId(
        statuses
          .flatMap((page) => page.data.statuses)
          .map(({ id, context, state }) => ({ id, context, state })),
      ),
    };
  }
  return { facts, updatedAt: data.updated_at };
};

const link = (item, facts) =>
  `https://github.com/${item.repository}/${facts?.pull ? "pull" : "issues"}/${item.number}`;

const runGit = promisify(execFile);

// Git's output in a directory. With `optional`, an unsuccessful exit gives
// null; any other failure, such as a missing git or a timeout, is an error.
const git = async (directory, args, { optional = false, timeout = 0 } = {}) => {
  try {
    const { stdout } = await runGit("git", ["-C", directory, ...args], {
      timeout,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    });
    return stdout;
  } catch (error) {
    if (optional && typeof error.code === "number") return null;
    const detail = error.stderr?.trim().split("\n")[0] || error.message;
    throw new Error(`git ${args.join(" ")} failed in ${directory}: ${detail}`, {
      cause: error,
    });
  }
};

// The observation file, in the workbench's Git directory so it is never
// committed.
const observationPath = async (workbench) => {
  const path = await git(workbench, ["rev-parse", "--git-path", "workbench-observation.json"]);
  return resolve(workbench, path.trim());
};

// Seam (deferred): owning-session record attribution; consumers: 1 (wait);
// extract at 3. The caller supplies its private token; receipts live only in
// this checkout's Git directory for the lifetime of the armed wait.
const editReceipts = async (workbench, token) =>
  join(dirname(await observationPath(workbench)), `workbench-wait-${digestOf(token)}`);

const publishRecord = (workbench, path, body, receipts, create = false, previous = readRecord(path)) => {
  const temporary = mkdtempSync(join(dirname(path), ".workbench-write-"));
  const staged = join(temporary, "record");
  try {
    writeFileSync(staged, body, { mode: previous?.mode });
    // Install the receipt before the record so the file event can't race it.
    // The prepared receipt directory may disappear once the wait ends.
    if (receipts) {
      const { revision } = readRecord(staged);
      try {
        writeFileSync(
          join(receipts, revision),
          JSON.stringify({
            path: relative(workbench, path),
            previous: previous?.revision ?? null,
            digest: previous?.digest ?? null,
          }),
          { flag: "wx" },
        );
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    if (readRecord(path)?.revision !== previous?.revision)
      throw new Error(`${relative(workbench, path)} changed during write; reread it before retrying`);
    if (create) linkSync(staged, path);
    else renameSync(staged, path);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
};

// Map parsed heading positions back to the original text so archived entries
// keep their line endings and all Markdown inside each decision.
const inboxHeadings = (body) => {
  const crlfs = body.matchAll(/\r\n/g);
  let next = crlfs.next();
  let extra = 0;
  return markdownTokenSpans(body).flatMap(({ token, index }) => {
    if (token.type !== "heading") return [];
    while (!next.done && next.value.index - extra < index) {
      extra++;
      next = crlfs.next();
    }
    return [{ start: index + extra, level: token.depth, title: markdownInlineText(token.tokens) }];
  });
};

const archiveInbox = async ({ workbench: root }, { waitToken, stdout }) => {
  const workbench = realpathSync(root);
  const receipts = waitToken ? await editReceipts(workbench, waitToken) : undefined;
  const inboxPath = join(workbench, "inbox.md");
  const archivePath = join(workbench, "inbox-archive.md");
  const inbox = readRecord(inboxPath);
  if (!inbox) throw new Error("missing inbox.md");
  const body = inbox.body.toString("utf8");
  const headings = inboxHeadings(body).filter(({ level }) => level <= 3);
  const answered = headings.findIndex(({ level, title }) => level === 2 && title === "Answered");
  const eol = /\r\n?|\n/.exec(body)?.[0] ?? "\n";
  const withoutLineEndings = (text) => text.replace(/(?:\r\n?|\n)+$/, "");
  const sectionEnd = (positions, index, length) => positions[index + 1]?.start ?? length;
  const archive = readRecord(archivePath);
  const previous = archive?.body.toString("utf8") ?? `# Inbox archive${eol}`;
  const archived = new Map();
  const existing = inboxHeadings(previous).filter(({ level }) => level <= 3);
  for (const [index, { start, title, level }] of existing.entries()) {
    const fragment = anchor(title);
    const entry = withoutLineEndings(previous.slice(start, sectionEnd(existing, index, previous.length)));
    archived.set(fragment, level === 3 && !archived.has(fragment) ? entry : null);
  }
  const additions = [];
  const edits = [];
  for (let index = answered + 1; answered !== -1 && headings[index]?.level === 3; index++) {
    const { start, title } = headings[index];
    const end = sectionEnd(headings, index, body.length);
    const entry = body.slice(start, end);
    const content = withoutLineEndings(entry);
    const heading = entry.split(/\r\n?|\n/, 1)[0];
    const fragment = anchor(title);
    const pointer = `${heading}${eol}${eol}[Read the archived decision](inbox-archive.md#${encodeURIComponent(fragment)})`;
    if (!fragment) throw new Error("an Answered heading needs a linkable name");
    if (content === pointer) {
      if (!archived.get(fragment)) throw new Error(`missing archived decision for ${title}`);
      continue;
    }
    if (archived.has(fragment) && archived.get(fragment) !== content)
      throw new Error(`archive heading conflicts with Answered entry: ${title}`);
    if (!archived.has(fragment)) additions.push(content);
    archived.set(fragment, content);
    const suffix = end < body.length ? eol + eol : eol;
    edits.push({ start, end, pointer: pointer + suffix });
  }
  if (edits.length) {
    // Install archive content first. On retry, an identical archived entry
    // needs only its inbox pointer, so a failed second write cannot lose or duplicate it.
    if (additions.length) {
      let updated = previous;
      for (const entry of additions) {
        if (!updated.endsWith(eol)) updated += eol;
        if (!updated.endsWith(eol + eol)) updated += eol;
        updated += entry + eol;
      }
      publishRecord(workbench, archivePath, updated, receipts, !archive, archive);
    }
    let updated = body;
    for (const { start, end, pointer } of edits.reverse())
      updated = updated.slice(0, start) + pointer + updated.slice(end);
    publishRecord(workbench, inboxPath, updated, receipts, false, inbox);
  }
  stdout.write(`Archived ${edits.length} Answered inbox entries.\n`);
  return 0;
};

const writeRecord = async ({ workbench: root, record }, { input, waitToken }) => {
  if (!waitToken)
    throw new Error("write requires the owning wait's WORKBENCH_WAIT_TOKEN");
  const workbench = realpathSync(root);
  const path = resolve(workbench, record);
  const label = relative(workbench, path);
  const directory = dirname(path);
  if (!label || label.split(sep)[0] === ".." ||
      directory !== realpathSync(directory))
    throw new Error("write requires a record in the workbench");
  const body = await input();
  const name = basename(path);
  const topRecord = ["index.md", "inbox.md"].includes(label);
  const launchBrief = name.endsWith(".md") && name !== "log.md" && reportOf(body);
  const planRecord = directory !== workbench && workbenchOf(directory) === workbench &&
    (name === "plan.md" || launchBrief);
  if (!topRecord && !planRecord)
    throw new Error(`${label} is not an index, inbox, plan or launch brief`);
  publishRecord(workbench, path, body, await editReceipts(workbench, waitToken));
  return 0;
};

const appendLog = async ({ workbench: root, plan }, { input, now }) => {
  const workbench = realpathSync(root);
  const directory = resolve(workbench, plan);
  const label = relative(workbench, directory);
  if (!label || label.split(sep)[0] === ".." || directory !== realpathSync(directory) ||
      workbenchOf(directory) !== workbench || !existsSync(join(directory, "plan.md")))
    throw new Error("append-log requires a plan directory in the workbench");

  const [first, ...evidence] = (await input()).trim().split(/\r\n?|\n/);
  const event = first.replace(/^(?:[-*+]|\d+[.)])[ \t]+/, "");
  if (!event) throw new Error("append-log requires event content on standard input");
  if (/^\d{4}-\d{2}-\d{2}(?:[Tt\s]|$)/.test(event))
    throw new Error("append-log takes event content without a timestamp");

  const time = `${new Date(now()).toISOString().slice(0, 16)}Z`;
  // Only the stamped line can act as a receipt. Quote continuation lines as evidence.
  const entry = [`- ${time} ${event}`, ...evidence.map((line) => (line ? `  > ${line}` : "  >"))];
  const { O_APPEND, O_CREAT, O_NOFOLLOW, O_WRONLY } = constants;
  const log = openSync(join(directory, "log.md"), O_APPEND | O_CREAT | O_NOFOLLOW | O_WRONLY);
  try {
    writeFileSync(log, `\n${entry.join("\n")}\n`);
  } finally {
    closeSync(log);
  }
  return 0;
};

const unattributedRecordChange = (
  receipts, path, beforeDigest, afterDigest, beforeRevision, afterRevision,
) => {
  let change = fileChange(beforeDigest, afterDigest);
  if (!receipts || !afterRevision || afterRevision === beforeRevision) return change;
  let revision = afterRevision;
  for (;;) {
    const text = readText(join(receipts, revision));
    if (text === null) return change;
    const edit = JSON.parse(text);
    if (edit.path !== path) return change;
    if (beforeRevision === undefined
      ? edit.digest === beforeDigest
      : edit.previous === beforeRevision)
      return null;
    // A broken receipt chain can expose another writer even when the final bytes match.
    if (beforeRevision !== undefined || edit.digest !== beforeDigest) change ??= "changed";
    if (edit.previous === null) return change;
    revision = edit.previous;
  }
};

const loadObservation = async (workbench) =>
  JSON.parse(readText(await observationPath(workbench)) ?? "{}");

// Re-read before decisions and writes: an armed wait and on-demand status share
// cadence and cooldown, but keep their own successful observation baselines.
const mergeSchedule = (...observations) => {
  const polls = observations.map(({ trackerPollAt }) => trackerPollAt).filter(Number.isFinite);
  const cooldowns = observations.map(({ cooldown }) => cooldown).filter(Boolean);
  const retryAt = cooldowns.map(({ retryAt }) => retryAt).filter(Boolean).sort().at(-1);
  // A supplied timestamp and a refusal without one impose independent bounds.
  const intervals = cooldowns.flatMap((cooldown) =>
    cooldown.intervalAt !== undefined ? [cooldown.intervalAt] : cooldown.retryAt ? [] : [cooldown.observedAt],
  );
  return {
    ...(polls.length ? { trackerPollAt: Math.max(...polls) } : {}),
    ...(cooldowns.length ? {
      cooldown: {
        observedAt: Math.max(...cooldowns.map(({ observedAt }) => observedAt)),
        ...(retryAt ? { retryAt } : {}),
        ...(retryAt && intervals.length ? { intervalAt: Math.max(...intervals) } : {}),
      },
    } : {}),
  };
};

const saveObservation = async (workbench, facts, schedule) => {
  const path = await observationPath(workbench);
  const saved = JSON.parse(readText(path) ?? "{}");
  schedule = mergeSchedule(saved, schedule);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    `${JSON.stringify({ ...schedule, facts: facts ? Object.fromEntries(facts) : saved.facts ?? {} })}\n`,
  );
  return schedule;
};

// The workbench checkout's upstream, or null without a branch upstream.
const upstreamOf = async (workbench) => {
  const top = (
    await git(workbench, ["rev-parse", "--show-toplevel"], { optional: true })
  )?.trim();
  if (!top) return null;
  const branch = (
    await git(top, ["symbolic-ref", "--quiet", "HEAD"], { optional: true })
  )?.trim();
  if (!branch) return null;
  const [ref, remote] = (
    await git(top, ["for-each-ref", "--format=%(upstream)%00%(upstream:remotename)", branch])
  )
    .trim()
    .split("\0");
  return ref && remote ? { top, ref, remote } : null;
};

// Upstream commits the checkout lacks that touch a local item, oldest first.
// A directory's glob `*` matches no `/`, so it covers only direct files.
const unheldCommits = async (upstream, items) => {
  const pathspecs = items.flatMap((item) => {
    const path = relative(upstream.top, item.path);
    if (path.split(sep)[0] === "..") return [];
    if (item.kind === "briefs")
      return [...item.entries.keys()].map((name) => `:(literal)${join(path, name)}`);
    const escaped = path.replaceAll(/[*?[\\]/g, "\\$&");
    return [item.kind === "dir" ? `:(glob)${escaped}/*` : `:(literal)${path}`];
  });
  if (!pathspecs.length) return [];
  await git(upstream.top, ["fetch", upstream.remote], { timeout: requestTimeoutMs });
  const listed = await git(upstream.top, [
    "rev-list",
    "--reverse",
    "--ignore-missing",
    upstream.ref,
    "--not",
    "HEAD",
    "--",
    ...pathspecs,
  ]);
  return listed.split("\n").filter(Boolean);
};

const readLocal = (item, revisions) => {
  if (item.kind === "file") {
    if (!revisions || item.reloadOnly) return fileDigest(item.path);
    const snapshot = readRecord(item.path);
    revisions.set(item.label, snapshot?.revision ?? null);
    return snapshot?.digest ?? null;
  }
  if (item.kind === "briefs") {
    return Object.fromEntries(
      [...item.entries].map(([name, { digest, revision }]) => {
        revisions?.set(join(item.label, name), revision);
        return [name, digest];
      }),
    );
  }
  return (item.kind === "dir" ? incomingDigests : launchFinished)(item.path);
};

// How a file changed between two digests; null when it did not.
const fileChange = (before, after) => {
  if (before === after) return null;
  if (before === null) return "created";
  if (after === null) return "removed";
  return "changed";
};

// How one item changed between two reads; empty when it did not.
const changes = (item, before, after) => {
  if (item.kind === "dir")
    // Observations saved by older versions can include non-message files.
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter(isMarkdownName)
      .sort()
      .flatMap((name) => {
        const how = fileChange(before[name] ?? null, after[name] ?? null);
        return how ? [`file ${name} ${how}`] : [];
      });
  const found = [];
  if (before.head !== after.head)
    found.push(`head changed from ${before.head} to ${after.head}`);
  if (JSON.stringify(before.checks) !== JSON.stringify(after.checks))
    found.push(
      `checks changed from ${JSON.stringify(before.checks)} to ${JSON.stringify(after.checks)}`,
    );
  if (before.state !== after.state)
    found.push(`state changed from ${before.state} to ${after.state}`);
  const added = after.labels.filter((label) => !before.labels.includes(label));
  const removed = before.labels.filter((label) => !after.labels.includes(label));
  if (added.length || removed.length)
    found.push(
      `labels ${[
        added.length > 0 && `added ${added.join(", ")}`,
        removed.length > 0 && `removed ${removed.join(", ")}`,
      ]
        .filter(Boolean)
        .join("; ")}`,
    );
  if (JSON.stringify(before.gates ?? []) !== JSON.stringify(after.gates ?? []))
    found.push(`delivery gates changed from ${JSON.stringify(before.gates ?? [])} to ${JSON.stringify(after.gates ?? [])}`);
  const seen = new Set(before.comments.map((comment) => comment.id));
  for (const comment of after.comments)
    if (!seen.has(comment.id)) found.push(`new comment ${comment.url}`);
  const known = new Map(before.linked.map((pull) => [pull.url, pull.state]));
  for (const pull of after.linked) {
    const state = known.get(pull.url);
    if (state === undefined)
      found.push(`linked pull request ${pull.url} (${pull.state})`);
    else if (state !== pull.state)
      found.push(`linked pull request ${pull.url} changed from ${state} to ${pull.state}`);
  }
  const linked = new Set(after.linked.map((pull) => pull.url));
  for (const url of known.keys())
    if (!linked.has(url)) found.push(`linked pull request ${url} removed`);
  return found;
};

// Where an open tracker item's next move lies, from its observed facts.
const place = (facts) => {
  const has = (label) => facts.labels.includes(label);
  if (has("state:triage")) return ["mine", "state:triage"];
  if (has("state:grill")) return ["mine", "state:grill"];
  if (facts.gates?.length)
    return ["owner", [...(has("state:owner") ? ["state:owner"] : []), ...facts.gates].join("; ")];
  if (has("state:owner")) return ["owner", "state:owner"];
  if (facts.pull || facts.linked.some(({ state }) => state === "open"))
    return ["quiet", "delivery"];
  if (has("state:reporter") || has("state:carried")) return ["quiet", "third party"];
  if (has("wontfix")) return ["quiet", "wontfix"];
  if (has("state:ready")) return ["quiet", "pickup"];
  return ["mine", "no state the rules place"];
};

// Only pickup candidates need the complete issue-contract observation. Read
// it through the same installed runtime as the readiness command, and keep
// the evidence out of the wait command's saved tracker observations.
const verifyPickup = async (connection, number, facts, accounts) => {
  const {
    issueContractAccountFiles,
    issueContractResult,
    latestReadinessApplication,
    observedChangeId,
    pinnedIssueContractAccounts,
    readIssueContractVerdictObservation,
    verdictFormat,
  } = /** @type {typeof import("../../../vendor/repo-canon/validate-issue-contract.mjs")} */ (
    await import(runtimeModule("vendor/repo-canon/validate-issue-contract.mjs"))
  );
  const repository = connection.repository.path.toLowerCase();
  if (!accounts.has(repository))
    accounts.set(
      repository,
      pinnedFiles(connection, issueContractAccountFiles).then(
        (pinned) => pinnedIssueContractAccounts(pinned, { allowLegacyGithub: true }).resultAccount,
      ),
    );
  // A missing trusted login refuses before this point. At `github`, a
  // malformed selection cannot change the Actions account readiness trusts.
  const { login } = await accounts.get(repository);

  const tracker = connection.issueTracker;
  const comments = await tracker.comments(number);
  if (comments.some(({ author }) => !author?.login))
    throw new Error("A comment author is unavailable for the readiness observation.");
  const { comment, state: verdict } = issueContractResult(comments, login);
  if (!comment) throw new Error(`The trusted v5 verdict is missing (expected @${login}).`);
  if (verdict?.format !== verdictFormat)
    throw new Error("The trusted verdict is malformed or is not v5.");
  if (verdict.grant.status !== "current")
    throw new Error(`The readiness grant is ${verdict.grant.status}.`);
  if (verdict.contract.status !== "valid")
    throw new Error(`The selected contract is ${verdict.contract.status}; its current grant waits for valid reevaluation.`);

  const [issue, events] = await together([
    tracker.issue(number),
    tracker.labelChanges(number),
  ]);
  if (
    issue.state !== "open" ||
    !isDeepStrictEqual(issue.labels.toSorted(), facts.labels) ||
    !isDeepStrictEqual(byId(comments).map(({ id }) => id), byId(facts.comments).map(({ id }) => id))
  )
    throw new Error("Tracker facts changed during the readiness read.");
  if (!isDeepStrictEqual(verdict.grant.application, latestReadinessApplication(issue, events)))
    throw new Error("The grant does not match the latest readiness application.");
  if (verdict.evaluation.observedEventId !== observedChangeId(events, login))
    throw new Error("The verdict has not observed the latest readiness change.");

  const live = await readIssueContractVerdictObservation(connection, issue, comments, events, login);
  const { source } = verdict.contract;
  const edit = source.type === "issue-body"
    ? source.id === issue.nodeId && live.bodyEdit
    : live.commentEdits.find(({ id }) => id === source.id)?.edit;
  if (!edit || !isDeepStrictEqual(edit, source.edit))
    throw new Error("The selected source edit changed since the verdict.");
  if (!isDeepStrictEqual(live, verdict.observation))
    throw new Error("The verdict's source observation is stale.");
};

const status = async (options, { readTrackers, now, stdout }) => {
  const { workbench } = options;
  const grillSkill = handSkill(options.stages, "Grill");
  const records = readRecords(workbench);
  let execution;
  try { execution = readExecution(workbench); }
  catch (error) { records.unavailable.push({ item: "execution decision", reason: error.message }); }
  const { facts: saved = {}, ...initialSchedule } = await loadObservation(workbench);
  let schedule = initialSchedule;
  const observed = new Map();
  const reads = new Map();
  const mine = [];
  const owner = [];
  const running = [];
  const stale = [];
  const quiet = { pickup: 0, delivery: 0, "third party": 0, wontfix: 0 };
  const line = (target, what, where) => target.push(`- ${what} · ${where}`);
  for (const item of records.watches.filter(({ kind }) => kind !== "tracker"))
    try {
      observed.set(item.key, readLocal(item));
    } catch (error) {
      if (item.kind !== "launch")
        records.unavailable.push({ item: item.label, reason: error.message });
      else line(running, `unavailable: ${item.label} (${error.message})`, item.brief);
    }
  const trackers = records.watches.filter(({ kind }) => kind === "tracker");
  schedule = mergeSchedule(schedule, await loadObservation(workbench));
  const result = await readTrackers(
    trackers,
    now() < cooldownUntil(schedule.cooldown) ? schedule.cooldown : undefined,
    saved,
    true,
  );
  if (result.cooldown) schedule.cooldown = result.cooldown;
  for (const [index, item] of trackers.entries()) {
    const read = result.reads[index];
    reads.set(item.key, read);
    if (read.facts) observed.set(item.key, read.facts);
    else if (read.cooldown && Object.hasOwn(saved, item.key))
      observed.set(item.key, saved[item.key]);
  }
  for (const item of records.watches.filter(({ kind }) => kind === "tracker")) {
    const where = item.rows.join(", ");
    const { facts, updatedAt, error, cooldown, placement } = reads.get(item.key);
    if (cooldown) {
      mine.push(`- ${rateLimitLine(item, result.cooldown, now())}`);
      continue;
    }
    if (error) {
      line(mine, `unavailable: ${link(item)} (${error.message})`, where);
      continue;
    }
    if (facts.state !== "open") continue;
    const grill = !facts.pull && facts.labels.includes("state:grill");
    if (grill) {
      const conflicts = records.inbox.filter((entry) => entry.keys.includes(item.key) || item.rows.includes(entry.plan));
      if (conflicts.length)
        throw new Error(`${link(item, facts)} (${where}) grill is in the Open inbox: ${conflicts.map((entry) => `${entry.link} ${entry.heading}`).join(", ")}; route it to its Grill session`);
    }
    const [group, what] = placement;
    if (group === "quiet") {
      quiet[what] += 1;
      if (now() - Date.parse(updatedAt) > options["stale-after"] * 1000)
        line(stale, `${link(item, facts)} unchanged since ${updatedAt}`, where);
    } else if (grill) {
      if (!records.launches.some((launch) => launch.operation === "Grill" && launch.target === item.key && observed.get(launch.key) === false))
        line(mine, `${link(item, facts)} start or resume its Grill session with ${grillSkill}`, where);
    } else line(group === "owner" ? owner : mine, `${link(item, facts)} ${what}`, where);
  }
  for (const row of records.rows)
    if (row.keys.every((key) => reads.get(key).facts && reads.get(key).facts.state !== "open"))
      line(mine, `${row.plan}/plan.md every linked issue closed`, row.where);
  for (const launch of records.launches) {
    if (!observed.has(launch.key)) continue;
    if (observed.get(launch.key))
      line(mine, `${launch.label} finished; read the report`, launch.brief);
    else line(running, `${launch.label} report pending`, launch.brief);
  }
  for (const name of records.incoming) line(mine, `${name} message`, "—");
  for (const entry of records.inbox)
    line(owner, `${entry.link} ${entry.heading}`, entry.plan);
  try {
    await saveObservation(workbench, observed, schedule);
  } catch (error) {
    records.unavailable.push({ item: "observation file", reason: error.message });
  }
  for (const { item, reason } of records.unavailable)
    line(mine, `unavailable: ${item} (${reason})`, "—");
  const group = (name, lines) => [name, ...(lines.length ? lines : ["- none"])];
  stdout.write(
    [
      `Orchestrator: ${records.orchestrator ?? "unavailable: index.md (no Orchestrator: line)"}`,
      ...records.plans.map(
        ({ name, done }) =>
          `${name}/plan.md · Done means ${done ? done.map((met) => (met ? "●" : "○")).join("") : "unavailable"}`,
      ),
      ...(execution ? Object.entries(execution.plans).map(([name, state]) =>
        `Execution: ${name} ${state} · lane ${execution.lanes.find((lane) => lane.order.includes(name)).name} · ${execution.date} ${execution.source}`,
      ) : []),
      "",
      ...group("My move", mine),
      ...group("Owner's move", owner),
      ...group("Running", running),
      `Waiting quietly: ${quiet.pickup} state:ready (pickup), ${quiet.delivery} open pull request (delivery), ${quiet["third party"]} state:reporter or state:carried (third party)${quiet.wontfix ? `, ${quiet.wontfix} wontfix (stopped)` : ""}`,
      ...group(`Stale (unchanged for over ${options["stale-after"]} seconds)`, stale),
    ].join("\n") + "\n",
  );
  return 0;
};

const duties = [
  "Use this brief as the invoked skill's task context.",
  "Before an operation makes relay late, expose prerequisite owner steps in the report, with the preceding operation's timing and evidence and the actual latest start when one exists; complete the owner-wait report before that opportunity passes.",
  "Write the complete launch report, with open questions in it, commit the workbench writes and push when the workbench has a remote. Hand back through the report only; send no closing message to the orchestrating thread. End the report with the final line exactly: status: done",
];

// The Hand skill cell of the stage, named exactly as the rules file's
// Canonical stages table names it; refused when the cell names no skill.
const handSkill = (rules, stage) => {
  const table = (
    sections(readFileSync(rules, "utf8")).get("Canonical stages") ?? []
  ).filter((line) => line.trim().startsWith("|"));
  const header = table.length ? cells(table[0]) : [];
  const column = header.indexOf("Hand skill");
  if (header[0] !== "Stage" || column < 0)
    throw new Error(
      `${rules} has no Canonical stages table with Stage and Hand skill columns`,
    );
  const row = table.slice(2).map(cells).find(([name]) => name === stage);
  if (!row)
    throw new Error(
      `unknown stage ${stage}; name it exactly as the Canonical stages table in ${rules} does`,
    );
  if (!/`[^`]+`/.test(row[column] ?? ""))
    throw new Error(
      `stage ${stage} is refused: its Hand skill cell names no skill (${row[column]})`,
    );
  return row[column];
};

const slug = (text) =>
  text
    .toLowerCase()
    .replace(/^https:\/\/github\.com\//, "")
    .replaceAll(/[^\p{L}\p{N}]+/gu, "-")
    .replaceAll(/^-|-$/g, "");

// Seam (deferred): skill input declarations; consumers: 2 (brief and launch); extract at 3.
const handoff = (options) => {
  const { stage, target, plan, stages, skill: choice, invocation: format } = options;
  const directory = resolve(plan);
  if (!statSync(directory, { throwIfNoEntry: false })?.isDirectory())
    throw new Error(`--plan names no plan directory: ${directory}`);
  if (!slug(target) || /[\r\n]/.test(target))
    throw new Error("<target> must name one target on one line");
  const skill = handSkill(stages, stage);
  const choices = [...skill.matchAll(/`([^`]+)`(?: in ([\w-]+) mode\b)?/g)];
  const selected = choices.length === 1 && !choice
    ? choices[0]
    : choices.find(([, name]) => name === choice);
  if (!selected)
    throw new Error(
      `stage ${stage} requires --skill with one of: ${choices.map(([, name]) => name).join(", ")}`,
    );
  const [, name, mode] = selected;
  const prefixes = { slash: "/", dollar: "$" };
  if (!Object.hasOwn(prefixes, format))
    throw new Error(
      `handoff required for ${stage}: ${target} (${name}): unsupported invocation format ${format}; use a host launcher with slash or dollar skill invocation`,
    );
  const invocation = prefixes[format] + [name, mode, target].filter(Boolean).join(" ");
  return { directory, skill, invocation };
};

const requireAdmission = (options) => {
  const admission = checkAdmission(options);
  if (!admission.allowed) throw new Error(`admission refused: ${admission.reason}`);
  return admission;
};

const checkLaunchTarget = async ({ stage, target }, connect) => {
  const tracked = trackerTarget(target);
  if (tracked) {
    let facts;
    try {
      ({ facts } = await readTracker(tracked, connect(tracked.repository)));
      if (!["open", "closed", "merged"].includes(facts.state))
        throw new Error(`unavailable target state: ${facts.state}`);
    } catch (error) {
      throw new Error(`cannot read target ${target}: ${error.message}`, { cause: error });
    }
    if (["Specification", "Tickets", "Implement"].includes(stage) && facts.state !== "open")
      throw new Error(`stage ${stage} is refused for target ${target}: ${facts.state}`);
  }
  return tracked;
};

const brief = async (options, { connect, input, now, stdout, waitToken }) => {
  const { stage, target, row, model, reason } = options;
  if (!/^[^@\s]+@[^@\s]+$/.test(model))
    throw new Error(
      `--model must take the model: label's <model>@<effort> form, not ${model}`,
    );
  if (/[\r\n]/.test(reason)) throw new Error("--reason must be one line");
  const { directory, skill, invocation } = handoff(options);
  const admission = requireAdmission(options);
  const context = (await input()).replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd();
  if (!context) throw new Error("refused: an empty Context on standard input");
  const tracked = await checkLaunchTarget(options, connect);
  // Only a Close review's architecture review names a bare <owner>/<name>.
  const repository = tracked
    ? tracked.repository
    : stage === "Close" &&
      row === "Close reviews" &&
      /^[\w.-]+\/[\w.-]+$/.test(target) &&
      target;
  // Numbered until neither the brief nor its report exists.
  const date = new Date(now()).toISOString().slice(0, 10);
  const stem = `brief-${slug(stage)}-${slug(target)}-${date}`;
  const taken = (name) =>
    [name, `${name}-report`].some((file) => existsSync(join(directory, `${file}.md`)));
  let name = stem;
  for (let number = 2; taken(name); number += 1) name = `${stem}-${number}`;
  const content = [
    invocation,
    "",
    `# ${stage}: ${target}`,
    "",
    `Operation: ${stage}`,
    `Admission: ${JSON.stringify(admission)}`,
    `Skill: ${skill}`,
    `Target: ${target}`,
    `Plan/row: ${basename(directory)}/${row}`,
    `Workspace: ${
      repository
        ? `a fresh worktree of ${repository} on its default branch, removed when done; in the workbench, write only the report`
        : "no worktree; read the workbench and the tracker, and write in the workbench only the report"
    }`,
    `Model: ${model} — ${reason}`,
    `Launch report: ${join(directory, `${name}-report.md`)}`,
    "Final line: status: done",
    "",
    ...(stage === "Grill" ? [
      "Record dated owner decisions, published contract and independent review evidence, and pending tracker/plan actions in the designated report. The owning orchestrator consumes it, maintains orchestration records and checks current Implement admission immediately before releasing source-ticket readiness. Keep the separate execution decision explicit; return a withheld decision as a hold. Leave readiness release to that orchestrator.",
      "",
    ] : []),
    ...duties.flatMap((duty) => [duty, ""]),
    "## Context",
    "",
    context,
    "",
    "status: done",
    "",
  ].join("\n");
  const path = join(directory, `${name}.md`);
  if (waitToken) {
    const workbench = workbenchOf(directory);
    publishRecord(workbench, path, content, await editReceipts(workbench, waitToken), true);
  } else writeFileSync(path, content, { flag: "wx" });
  stdout.write(content);
  return 0;
};

const launch = async (options, { connect, input, stdout }) => {
  const { stage, target, row } = options;
  const { directory, invocation } = handoff(options);
  const prompt = await input();
  if (prompt.split(/\r?\n/, 1)[0] !== invocation)
    throw new Error(
      `launch refused: put ${invocation} alone on the first line of the generated brief`,
    );
  // Admission applies to the operation named in the brief, before its Context.
  const [, , metadata = ""] = prompt.split(/\r?\n\r?\n/, 3);
  const fields = metadata.split(/\r?\n/);
  const report = /^Launch report: (.+)$/m.exec(metadata)?.[1];
  if (
    !fields.includes(`Operation: ${stage}`) ||
    !fields.includes(`Target: ${target}`) ||
    !fields.includes(`Plan/row: ${basename(directory)}/${row}`) ||
    !report ||
    dirname(report) !== directory
  )
    throw new Error(
      `launch refused for ${stage}: ${target}; use the brief generated for this stage, target, plan and row`,
    );
  requireAdmission(options);
  await checkLaunchTarget(options, connect);
  // Seam (deferred): hand launch delivery; consumers: 2; extract at 3.
  if (options["check-only"]) {
    stdout.write(prompt);
    return 0;
  }
  const { error, status, signal } = spawnSync(options.launcher, [], {
    input: prompt,
    stdio: ["pipe", "inherit", "inherit"],
  });
  // Closing stdin early can produce EPIPE alongside the launcher's exit outcome.
  const exited = status !== null || signal !== null;
  if (error && (!exited || !("code" in error) || error.code !== "EPIPE")) throw error;
  if (status !== 0)
    throw new Error(
      `launcher ${options.launcher} exited with ${signal ?? `status ${status}`}`,
    );
  return 0;
};

// Resolves "time" after the duration, or with the event's value first.
const pause = (durationMs, event) =>
  new Promise((resolve) => {
    const startedAt = Date.now();
    let timeout;
    const tick = () => {
      const remaining = durationMs - (Date.now() - startedAt);
      if (remaining <= 0) return resolve("time");
      // Node turns delays above its signed 32-bit timer maximum into 1 ms.
      timeout = setTimeout(tick, Math.min(remaining, 2_147_483_647));
    };
    tick();
    event?.then((value) => {
      clearTimeout(timeout);
      resolve(value);
    });
  });

// File-system events in the directories holding local items. `next` settles
// once an event has arrived since the last `consume`.
const watchers = () => {
  const open = new Map();
  let fired = false;
  let settle;
  let pending;
  const fire = () => {
    fired = true;
    settle?.("event");
  };
  return {
    next: () =>
      (pending ??= new Promise((resolve) => {
        settle = resolve;
        if (fired) resolve("event");
      })),
    consume: () => {
      fired = false;
      settle = pending = undefined;
    },
    cover: (directories) => {
      for (const [directory, watcher] of open)
        if (!directories.has(directory)) {
          watcher.close();
          open.delete(directory);
        }
      for (const directory of directories)
        if (!open.has(directory)) {
          const watcher = watch(directory, fire);
          watcher.on("error", () => {
            watcher.close();
            open.delete(directory);
            fire();
          });
          open.set(directory, watcher);
        }
    },
    close: () => {
      for (const watcher of open.values()) watcher.close();
    },
  };
};

const existingAncestor = (path) => {
  while (!existsSync(path) && dirname(path) !== path) path = dirname(path);
  return path;
};

const wait = async (
  options,
  { readTrackers, pause: pauseFor, now, stdout, waitToken },
) => {
  const { workbench } = options;
  const startedAt = now();
  const limitMs = options["max-duration"] * 1000;
  const intervalMs = options.interval * 1000;
  const receipts = waitToken ? await editReceipts(workbench, waitToken) : undefined;
  if (receipts) {
    mkdirSync(receipts, { recursive: true, mode: 0o700 });
    mkdirSync(join(receipts, "active"));
  }
  const events = watchers();
  try {
    const { facts: saved = {}, ...initialSchedule } = await loadObservation(workbench);
    let schedule = initialSchedule;
    const baseline = new Map(Object.entries(saved));
    const upstream = await upstreamOf(workbench);
    let held = [];
    let upstreamPollAt = startedAt;
    const reportedLimits = new Set();
    let previousRevisions = new Map();
    for (;;) {
      events.consume();
      const records = readRecords(workbench);
      if (records.unavailable.length)
        throw new Error(
          records.unavailable
            .map(({ item, reason }) => `${item}: ${reason}`)
            .join("; "),
        );
      const items = records.watches;
      const local = items.filter(({ kind }) => kind !== "tracker");
      events.cover(
        new Set([
          workbench,
          ...local.map(({ kind, path }) =>
            existingAncestor(["dir", "briefs"].includes(kind) ? path : dirname(path)),
          ),
        ]),
      );
      const keys = new Set(items.map(({ key }) => key));
      for (const key of baseline.keys())
        if (!keys.has(key)) baseline.delete(key);
      const lines = [];
      const revisions = receipts ? new Map() : undefined;
      const compareRecord = (path, before, after) => {
        const change = unattributedRecordChange(
          receipts, path, before, after, previousRevisions.get(path), revisions?.get(path),
        );
        if (change) lines.push(`${path}: ${change}`);
      };
      const compare = (item, facts, label) => {
        if (item.kind === "launch") {
          if (facts) lines.push(`finished: read ${item.label}`);
        } else if (item.kind === "briefs") {
          if (baseline.has(item.key)) {
            const before = baseline.get(item.key);
            for (const name of new Set([...Object.keys(before), ...Object.keys(facts)])) {
              const path = join(label, name);
              compareRecord(path, before[name] ?? null, facts[name] ?? null);
            }
          }
        } else if (item.kind === "file") {
          if (!item.reloadOnly && baseline.has(item.key))
            compareRecord(label, baseline.get(item.key), facts);
        } else if (baseline.has(item.key))
          lines.push(
            ...changes(item, baseline.get(item.key), facts).map(
              (change) => `${label}: ${change}`,
            ),
          );
        baseline.set(item.key, facts);
      };
      for (const item of local) compare(item, readLocal(item, revisions), item.label);
      if (revisions) previousRevisions = revisions;
      schedule = mergeSchedule(schedule, await loadObservation(workbench));
      const retryAt = cooldownUntil(schedule.cooldown, intervalMs);
      const blocked = now() < retryAt;
      const fullPoll = schedule.trackerPollAt === undefined ||
        now() >= schedule.trackerPollAt + intervalMs;
      const polled = items.filter(
        (item) =>
          item.kind === "tracker" && (fullPoll || !baseline.has(item.key)),
      );
      const result = await readTrackers(
        polled,
        blocked ? schedule.cooldown : undefined,
        Object.fromEntries(baseline),
      );
      if (result.cooldown) schedule.cooldown = result.cooldown;
      const failure = result.reads.find((read) => read.error);
      if (failure) {
        await saveObservation(workbench, undefined, schedule);
        throw failure.error;
      }
      if (fullPoll && !blocked && !result.cooldown)
        schedule.trackerPollAt = now();
      for (const [index, item] of polled.entries()) {
        const read = result.reads[index];
        if (read.facts) compare(item, read.facts, link(item, read.facts));
      }
      if (blocked || result.cooldown) {
        for (const item of items.filter(({ kind }) => kind === "tracker")) {
          const index = polled.indexOf(item);
          if (index >= 0 && result.reads[index].facts) continue;
          const line = rateLimitLine(item, schedule.cooldown, now());
          if (!reportedLimits.has(line)) {
            stdout.write(`${line}\n`);
            reportedLimits.add(line);
          }
        }
      }
      const deadline = startedAt + limitMs;
      if (now() >= upstreamPollAt || now() >= deadline) {
        if (upstream) {
          const commits = await unheldCommits(upstream, local);
          for (const commit of commits)
            if (!held.includes(commit))
              lines.push(`upstream commit ${commit} not yet pulled`);
          held = commits;
        }
        upstreamPollAt = now() + intervalMs;
      }
      schedule = await saveObservation(workbench, baseline, schedule);
      if (!lines.length && now() >= deadline)
        lines.push(
          `no item changed within the maximum duration of ${options["max-duration"]} seconds; arm the wait again`,
        );
      if (lines.length) {
        stdout.write(`${lines.join("\n")}\n`);
        return 0;
      }
      const trackerPollAt = Math.max(
        cooldownUntil(schedule.cooldown, intervalMs),
        (schedule.trackerPollAt ?? -Infinity) + intervalMs,
      );
      await pauseFor(
        Math.max(Math.min(trackerPollAt, upstreamPollAt, deadline) - now(), 0),
        events.next(),
      );
    }
  } finally {
    events.close();
    if (receipts) rmSync(receipts, { recursive: true, force: true });
  }
};

// `connect` turns an <owner>/<name> selector into a Postern connection with
// the GitHub CLI's current credential; `pause` waits a number of
// milliseconds, resolving "event" early when the given file-event promise
// does; `input` reads standard input; `waitToken` identifies owning writes;
// `now` gives the time; `stdout` and `stderr` receive the lines. Each is
// replaceable for fixtures. For status and wait, `fetch` is the underlying
// transport behind the shared queue; `connect` forwards its fetch option to
// Postern. Brief and launch read one target directly.
export const main = async (
  argv = process.argv.slice(2),
  {
    connect = connectionFor,
    fetch = globalThis.fetch,
    pause: pauseFor = pause,
    stdout = process.stdout,
    stderr = process.stderr,
    input = () => text(process.stdin),
    now = Date.now,
    waitToken = process.env.WORKBENCH_WAIT_TOKEN,
  } = {},
) => {
  if (argv.length === 1 && argv[0] === "--help") {
    stdout.write(`${usage}\n`);
    return 0;
  }
  let options;
  try {
    options = parseArguments(argv);
  } catch (error) {
    stderr.write(`${error.message}\n`);
    return 1;
  }
  const readTrackers = trackerReader(connect, fetch, now);
  try {
    if (options.command === "wait-token") {
      const token = randomUUID();
      mkdirSync(await editReceipts(options.workbench, token), { mode: 0o700 });
      stdout.write(`${token}\n`);
      return 0;
    }
    if (options.command === "write") return await writeRecord(options, { input, waitToken });
    if (options.command === "archive-inbox") return await archiveInbox(options, { waitToken, stdout });
    if (options.command === "append-log") return await appendLog(options, { input, now });
    if (options.command === "admission") {
      handSkill(options.stages, options.stage);
      const admission = checkAdmission(options);
      stdout.write(`${JSON.stringify(admission)}\n`);
      return admission.allowed ? 0 : 1;
    }
    if (options.command === "brief")
      return await brief(options, { connect, input, now, stdout, waitToken });
    if (options.command === "launch")
      return await launch(options, { connect, input, stdout });
    return options.command === "status"
      ? await status(options, { readTrackers, now, stdout })
      : await wait(options, { readTrackers, pause: pauseFor, now, stdout, waitToken });
  } catch (error) {
    stderr.write(`workbench.mjs: ${error.message}\n`);
    return 1;
  }
};

if (import.meta.main ?? executedAsScript(import.meta.url)) {
  process.exitCode = await main();
}
