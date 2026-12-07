// Adopts a published release into the fixture repository through `adopt` with
// an answers file, as an agent would without a terminal, and checks that the
// run completes with the GitHub remote setup deferred. The fixture and the
// answers file live in a temporary directory that is removed, and the fixture
// has no Git remote, so the run changes no repository or GitHub state. The
// workbench profile has no remote setup, and its adoption installs no rules
// and no `.github` file. A profile offering several check locations is adopted
// at `github`, where Repo Canon installs its workflows.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { resolveDeclarations } from "../standards-declarations.mjs";
import {
  assessments,
  files,
  scopes,
  workbenchFiles,
} from "./adoption-fixture.mjs";
import {
  ReleaseCheckFailure,
  fail,
  git,
  parseJson,
  run,
  withTemporaryDirectory,
} from "./support.mjs";

// The adopt reports of the public CLIs a release can require: v2 from CLI 10,
// v3 from CLI 11, and v4 from CLI 13.
export const adoptFormats = [
  "repo-standards/adopt/v2",
  "repo-standards/adopt/v3",
  "repo-standards/adopt/v4",
];
// The check location the fixture selects when its profile offers several.
export const fixtureCheckLocation = "github";
// The `--checks` flag selecting the fixture's location, which CLI 11 requires
// to inspect a profile offering several and earlier CLIs reject.
export const checkLocationArgs = (cliVersion) =>
  Number(cliVersion.split(".")[0]) >= 11
    ? ["--checks", fixtureCheckLocation]
    : [];
const fixtures = { standard: files, factory: files, workbench: workbenchFiles };

// The fixture has no GitHub remote, so every applicable remote setup fix in
// the selected source must be offered for deferral and remain deferred.
export function remoteSetupFor(
  manifest,
  profile,
  checks = fixtureCheckLocation,
) {
  const declarations = resolveDeclarations(manifest)[profile];
  if (!declarations) fail(`the source declares no ${profile} profile.`);
  return declarations
    .filter(
      (entry) =>
        (!entry.platform || entry.platform === "github") &&
        (!entry["check-locations"] ||
          entry["check-locations"].includes(checks)),
    )
    .flatMap(({ id, fixes = [] }) =>
      fixes
        .filter((fix) => fix["remote-setup"])
        .map((fix) => `${id}/${fix.id}`),
    );
}
// More rounds than a run needs: the template, the scopes, the start, and the
// assessments.
const maximumRounds = 10;

function createFixture(project, profile) {
  for (const [path, content] of Object.entries(fixtures[profile])) {
    mkdirSync(dirname(join(project, path)), { recursive: true });
    writeFileSync(join(project, path), content);
  }
  const fixtureGit = (...args) =>
    git([
      "-C",
      project,
      "-c",
      "user.name=Repo Canon release verification",
      "-c",
      "user.email=release-verification@example.invalid",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ]);
  fixtureGit("init", "--quiet", "--initial-branch=main");
  fixtureGit("add", "--all");
  fixtureGit("commit", "--quiet", "--no-verify", "--message", "Wordtally");
}

function adopt(cli, args, formats = adoptFormats) {
  const child = run(cli, ["adopt", ...args, "--json"]);
  const report = parseJson(child.stdout || child.stderr, "the adopt output");
  if (!formats.includes(report.format)) {
    const errors = (report.errors ?? []).map((error) => error.message);
    fail(
      `adopt failed: ${errors.join(" ") || (child.stderr || child.stdout).trim()}`,
    );
  }
  return report;
}

const fixId = (entry) => `${entry.declaration}/${entry.id}`;

export function checkOfferedDeferrals(question, requiredRemoteSetup) {
  const offered = question?.choices?.includes("defer")
    ? (question.details ?? []).map(fixId)
    : [];
  const missing = requiredRemoteSetup.filter((fix) => !offered.includes(fix));
  if (missing.length > 0)
    fail(
      `the inspection offers no deferral of remote setup ${missing.join(", ")}; starting would apply it.`,
    );
}

export function deferredSetupSummary(status) {
  const deferred = (status.deferred ?? []).map(fixId);
  return deferred.length > 0
    ? `remote setup ${deferred.join(" and ")} deferred`
    : "no remote setup";
}

// The answer the fixture gives a question, keeping one `adopt` proposed, such
// as a discovery script's draft. A run starts only on the `inspection` answer,
// so it names the inspection only once every other answer is in and the
// inspection is ready. A `checks` question keeps
// the location `adopt` proposes, from `--checks`, and otherwise selects
// `checks`, which must be one of the profile's offered locations.
export function fixtureAnswer(
  question,
  report,
  version,
  profile,
  checks = fixtureCheckLocation,
) {
  const { id } = question;
  const [kind, name] = id.split(":");
  switch (kind) {
    case "version":
      return version;
    case "profile":
      return profile;
    case "accounts":
      return question.answer;
    case "checks":
      if (question.answer) return question.answer;
      return question.choices?.includes(checks)
        ? checks
        : fail(
            `the ${profile} profile offers no ${checks} check location: ${JSON.stringify(question.choices)}`,
          );
    case "scope": {
      const open = question.details?.unresolved ?? [];
      if (open.length > 0)
        fail(`the ${name} scope has open questions: ${JSON.stringify(open)}`);
      return (
        question.answer ??
        scopes[name] ??
        fail(`the fixture has no ${name} scope.`)
      );
    }
    case "remote-setup":
      return "defer";
    case "inspection": {
      if (
        report.missing.some(
          (missing) => !/^(inspection|remote-setup)$/.test(missing),
        )
      )
        return null;
      return question.answer;
    }
    case "assessment":
      return (
        assessments[name] ?? fail(`the fixture has no ${name} assessment.`)
      );
    case "confirmation":
    case "fix":
      return fail(
        `the run asks to confirm a confirmation-required change (${id}): ${question.context}`,
      );
    default:
      return fail(`adopt asks an unexpected question ${id}.`);
  }
}

// The deferred remote setup that `status` reports for the completed run, and
// for the workbench profile, that the run deferred nothing and installed no
// rules or `.github` file.
export function checkStatus(cli, project, profile, requiredRemoteSetup) {
  const child = run(cli, ["status", "--project", project, "--json"]);
  const status = parseJson(child.stdout || child.stderr, "the status output");
  if (child.status !== 0)
    fail(
      `status failed: ${(status.errors ?? []).map((error) => error.message).join(" ")}`,
    );
  if (status.readyToCommit !== true)
    fail(
      `status does not report the run ready to commit: ${(status.readinessReasons ?? []).join(" ")}`,
    );
  const deferred = (status.deferred ?? []).map(fixId);
  const missing = requiredRemoteSetup.filter((fix) => !deferred.includes(fix));
  if (missing.length > 0)
    fail(
      `status does not list remote setup ${missing.join(", ")} as deferred.`,
    );
  if (profile === "workbench") {
    if (deferred.length > 0)
      fail(
        `status lists remote setup ${deferred.join(", ")} as deferred, but the workbench profile has none.`,
      );
    for (const path of [".repo-standards/rules", ".github"])
      if (existsSync(join(project, path)))
        fail(`the workbench adoption installed ${path}.`);
  }
  return status;
}

// Prepares the same fixture for fresh adoption and update verification.
export function adoptFixture(
  cli,
  source,
  version,
  profile,
  floor,
  directory,
  {
    requiredRemoteSetup,
    initialArgs = [],
    formats = adoptFormats,
    checks = fixtureCheckLocation,
  },
) {
  const project = join(directory, "project");
  const answersPath = join(directory, "answers.json");
  createFixture(project, profile);
  let report = adopt(
    cli,
    [source, ...initialArgs, "--project", project],
    formats,
  );
  const cliVersion = report.selection?.cli;
  if (cliVersion !== floor)
    fail(
      `adopt ran CLI ${cliVersion}, not the required minimum ${floor}; install ${floor} under REPO_STANDARDS_PREFIX.`,
    );
  for (let round = 1; round <= maximumRounds; round += 1) {
    switch (report.outcome) {
      case "complete": {
        const status = checkStatus(cli, project, profile, requiredRemoteSetup);
        return { project, cliVersion, status };
      }
      case "answers-required":
      case "contextual": {
        if (report.failedChecks?.length)
          fail(
            `the run's checks failed: ${report.failedChecks
              .map(
                (check) => `${check.declaration}/${check.id}: ${check.message}`,
              )
              .join(" ")}`,
          );
        const questions = report.answers.questions.map((question) => {
          const answer = fixtureAnswer(
            question,
            report,
            version,
            profile,
            checks,
          );
          if (question.id === "inspection" && answer != null)
            checkOfferedDeferrals(
              report.answers.questions.find(
                (entry) => entry.id === "remote-setup",
              ),
              requiredRemoteSetup,
            );
          return { ...question, answer };
        });
        writeFileSync(
          answersPath,
          `${JSON.stringify({ ...report.answers, questions }, null, 2)}\n`,
        );
        report = adopt(
          cli,
          ["--answers", answersPath, "--project", project],
          formats,
        );
        break;
      }
      default: {
        const blockers = (report.blockers ?? []).map(
          (blocker) => blocker.message ?? JSON.stringify(blocker),
        );
        fail(
          `the adoption is ${report.outcome}: ${[...blockers, report.run?.reason].filter(Boolean).join(" ")}`,
        );
      }
    }
  }
  return fail(
    `the adoption did not complete in ${maximumRounds} rounds; adopt last reported ${report.outcome}, missing ${report.missing.join(", ")}.`,
  );
}

// Adopts `version` with `profile` into a fresh fixture repository, through the
// CLI at `cli`, which must be at `floor`.
export function checkAdoption(
  cli,
  source,
  version,
  profile,
  floor,
  requiredRemoteSetup,
) {
  try {
    return withTemporaryDirectory("repo-canon-adopt-", (directory) => {
      const { cliVersion, status } = adoptFixture(
        cli,
        source,
        version,
        profile,
        floor,
        directory,
        { requiredRemoteSetup },
      );
      const setup = deferredSetupSummary(status);
      return {
        pass:
          `CLI ${cliVersion} adopted ${version} with the ${profile} profile into a fixture repository ` +
          `through adopt with an answers file; status reports the run ready to commit, ` +
          `with ${setup}${profile === "workbench" ? ", rules or .github file" : ""}.`,
      };
    });
  } catch (error) {
    if (!(error instanceof ReleaseCheckFailure)) throw error;
    return {
      failures: [
        `the ${profile} adoption of ${version} failed: ${error.message}`,
      ],
    };
  }
}
