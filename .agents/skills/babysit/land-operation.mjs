import { gitDelivery } from "./land-git.mjs";
import {
  carryReview,
  currentDeliveryEdit,
  deliveryBody,
  metadataEvidence,
  prRevision,
  reviewEvidence,
  validateDeliveryBody,
} from "./land-evidence.mjs";
import { LandingStop } from "./land-deadline.mjs";
import { mergePull } from "./merge.mjs";
import { pullDestination, requestData } from "./platform.mjs";
import { requestReview } from "./request.mjs";
import { decide, observeWait } from "./wait.mjs";
import { runtimeModule } from "./runtime-module.mjs";
import { HeadBranchLinks } from "./body-links.mjs";
import {
  InvalidTrustedReviewConfiguration,
  trustedReviewConfiguration,
} from "./trusted-review-config.mjs";

const { connect } =
  /** @type {typeof import("../../../vendor/postern/postern.mjs")} */ (
    await import(runtimeModule("vendor/postern/postern.mjs"))
  );

const stop = (outcome, detail, evidence = undefined) => {
  throw new LandingStop(outcome, detail, evidence);
};

class DestinationAdvanced extends Error {}

function mergeStop(outcome) {
  stop(
    outcome.kind === "changed" ? "review-needed" : outcome.kind,
    outcome.detail,
    outcome.evidence,
  );
}

function remoteRepository(remote) {
  const match =
    /^(?:(?:https:\/\/|ssh:\/\/(?:git@)?)github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)\/?$/i.exec(
      remote,
    );
  return match?.[1].replace(/\.git$/i, "").toLowerCase();
}

async function configurationFor(connection) {
  try {
    const configuration = await trustedReviewConfiguration(connection, {
      requiredChecks: true,
      hostedOnly: true,
    });
    if (configuration.location !== "github")
      stop(
        "error",
        `Unsupported required-check location ${configuration.location}. Land supports github checks.`,
      );
    return configuration;
  } catch (error) {
    if (error instanceof InvalidTrustedReviewConfiguration)
      stop("owner", error.message);
    throw error;
  }
}

export async function executeLanding(input, progress, attempt, fetch) {
  const { number, repository, validate } = input;
  const root = (
    await attempt.run("git", ["rev-parse", "--show-toplevel"])
  ).trim();
  const git = gitDelivery(attempt, root);
  const verifyOrigin = async () => {
    for (const flags of [[], ["--push"]]) {
      const remote = await git.value(
        "remote",
        "get-url",
        ...flags,
        "--all",
        "origin",
      );
      if (remoteRepository(remote) !== repository.toLowerCase())
        stop(
          "owner",
          "The origin fetch or push URL does not identify this PR's repository.",
        );
    }
  };
  await verifyOrigin();
  let credential;
  try {
    credential = (
      await attempt.run(
        "gh",
        ["auth", "token", "--hostname", "github.com"],
        root,
      )
    ).trim();
  } catch (error) {
    if (attempt.signal.aborted) throw error;
    stop(
      "owner",
      "Could not read the supplied GitHub CLI credential. Ask the owner how to proceed.",
    );
  }
  if (!credential)
    stop(
      "owner",
      "GitHub CLI supplied no credential. Ask the owner how to proceed.",
    );
  const connectionOptions = {
    credential,
    fetch: attempt.fetch(fetch),
  };
  const connectRepository = (path) =>
    connect(`https://github.com/${path}`, connectionOptions);
  const connection = connectRepository(repository);

  // Refreshes never check out the PR branch in the caller's worktree.
  let destination = await git.refresh();
  const original = {
    head: input.head,
    base: undefined,
    id: input.id,
    url: input.url,
    source: undefined,
  };
  let integrated = { head: original.head, base: undefined };
  let carried;
  const updates = [];
  let written = 0;
  let metadata;
  let expectedBody;
  let expectedTitle;
  let branch;
  const pushTimes = new Map();
  const checkReview = (
    pull,
    carried,
    configuration,
    { requireApproval = true } = {},
  ) =>
    reviewEvidence(connection, pull, original, carried, configuration, {
      connectRepository,
      requireApproval,
    });

  const live = async () => {
    const pull = await connection.pullRequests.pullRequest(number);
    if (pull.headCommit !== integrated.head)
      stop(
        "review-needed",
        "PR head changed. Review the live head before delivery.",
      );
    if (
      pull.state !== "open" ||
      pull.crossRepository ||
      pull.repository.toLowerCase() !== repository.toLowerCase() ||
      pull.baseBranch !== destination.branch ||
      (branch && pull.headBranch !== branch)
    )
      stop(
        "owner",
        "The PR is closed, cross-repository or its destination changed. Check the live PR before delivery.",
      );
    if (
      expectedBody !== undefined &&
      (pull.body !== expectedBody || pull.title !== expectedTitle)
    )
      stop(
        "owner",
        "The PR title or body changed. Re-establish its delivery evidence.",
      );
    return pull;
  };

  const requireDestination = async (pull) => {
    const current = await pullDestination(connection, pull);
    if (current.base !== destination.base)
      stop(
        "owner",
        "Git and GitHub disagree on the destination tip. Re-establish the live destination.",
      );
  };

  let pull = await live();
  await requireDestination(pull);
  const firstConfiguration = await configurationFor(connection);
  if (firstConfiguration.revision !== destination.base)
    stop(
      "owner",
      "Git and the trusted default-branch declaration disagree on the destination tip.",
    );
  branch = pull.headBranch;
  expectedBody = pull.body;
  expectedTitle = pull.title;
  await prRevision(connection, pull);
  await git.verifyRemoteHead(branch, original.head);
  await git.requireCommit(original.head);
  original.base = await git.value(
    "merge-base",
    original.head,
    destination.base,
  );
  integrated.base = original.base;

  const review = await checkReview(pull, carried, firstConfiguration);
  original.source = review.source;
  attempt.completed("holding review verified");

  const verifyUpdate = async (proof, current) => {
    if (current.head !== integrated.head)
      stop(
        "review-needed",
        "PR head changed during branch verification. Review the live head.",
      );
    if (current.base !== destination.base) throw new DestinationAdvanced();
    return git.verifyUpdate(proof, current);
  };

  const observed = async (
    configuration,
    updatedFrom,
    carriedFrom = undefined,
  ) => {
    const state = await observeWait(
      number,
      pushTimes,
      configuration.reviewer,
      configuration.policy,
      configuration.requiredChecks,
      connection,
      updatedFrom,
      configuration.resultAccount,
      { verifyUpdate, serial: true, carriedFrom },
    );
    if (state.head !== integrated.head)
      stop(
        "review-needed",
        "PR head changed during validation. Review the live head.",
      );
    return {
      ...state,
      outcome: decide({ ...state, now: Date.now(), startedAt: 0, limitMs: 0 }),
    };
  };

  const enforceWait = ({ validation, outcome }) => {
    if (validation.failing.length)
      stop(
        "failed",
        `Validation failed: ${validation.failing.map(({ name }) => name).join(", ")}. Fix the failing checks before delivery.`,
        validation.failing[0].link,
      );
    if (outcome.reviewer && !["reviewed", "skipped"].includes(outcome.reviewer))
      stop(
        "review-needed",
        `Required external review is incomplete (${outcome.reviewer}). Settle the review before delivery.`,
      );
  };

  // Each loop has either a confirmed stale base or pending validation.
  // Request and Delivery writes are done once per observed head.
  let configuration = firstConfiguration;
  const refreshAdvanced = async () => {
    const refreshed = await git.refresh();
    if (
      refreshed.branch !== destination.branch ||
      refreshed.base === destination.base
    )
      stop(
        "owner",
        "Could not confirm an advanced destination; re-establish the live base.",
      );
    destination = refreshed;
    configuration = await configurationFor(connection);
    metadata = undefined;
  };
  delivery: for (;;) {
    pull = await live();
    await requireDestination(pull);
    if (configuration.revision !== destination.base)
      stop(
        "owner",
        "The trusted check declaration changed while preparing delivery.",
      );
    const preflight = await mergePull(number, integrated.head, connection, {
      preflight: true,
    });
    if (!["ready", "stale"].includes(preflight.kind)) mergeStop(preflight);
    if (integrated.base !== destination.base) {
      // The first stale head and each replacement must have real completed review.
      if (updates.length >= 3) stop("owner", "base did not settle");
      const prior = await observed(
        configuration,
        undefined,
        updates.length ? original.head : undefined,
      );
      enforceWait(prior);
      await checkReview(pull, carried, configuration);
      const previous = integrated;
      integrated = await git.update({
        original,
        integrated,
        destination,
        updates: updates.length,
        branch,
        validate,
        beforePush: async () => {
          const current = await live();
          await checkReview(current, carried, configuration);
          const policy = await mergePull(number, integrated.head, connection, {
            preflight: true,
          });
          if (!["ready", "stale"].includes(policy.kind)) mergeStop(policy);
          await requireDestination(await live());
          await verifyOrigin();
        },
      });
      progress.head = integrated.head;
      updates.push(integrated.head);
      metadata = undefined;
      pull = await live();
      await checkReview(pull, undefined, configuration, {
        requireApproval: false,
      });
      carried = await attempt.write("carried review", () =>
        carryReview(connection, pull, original, integrated, previous),
      );
      attempt.completed("carried review posted");
      await checkReview(pull, carried, configuration);
    } else if (preflight.kind === "stale") {
      // The API observed a newer base after the local destination read.
      await refreshAdvanced();
      continue;
    }

    const updatedFrom = updates.length
      ? [original.base, original.head, integrated.base].join(":")
      : undefined;
    if (!metadata) {
      try {
        const request = await requestReview(number, connection, {
          updatedFrom,
          configuration,
          verifyUpdate,
          allowRequest: false,
        });
        if (request.pull.headCommit !== integrated.head)
          stop(
            "review-needed",
            "PR head changed while checking review requests. Review the live head.",
          );
      } catch (error) {
        if (error instanceof DestinationAdvanced) {
          await refreshAdvanced();
          continue delivery;
        }
        if (error instanceof HeadBranchLinks) stop("owner", error.message);
        throw error;
      }
    }

    for (;;) {
      pull = await live();
      const current = await pullDestination(connection, pull);
      if (current.base !== destination.base) break;
      let evidence;
      try {
        evidence = await observed(configuration, updatedFrom);
      } catch (error) {
        if (error instanceof DestinationAdvanced) break;
        throw error;
      }
      enforceWait(evidence);
      if (evidence.validation.checksPending) {
        await attempt.pause();
        continue;
      }

      if (!metadata) {
        const remainingUpdates = updates.slice(written);
        const managedEdit = currentDeliveryEdit(pull, configuration.revision);
        // A resumed edit still needs proof for the existing body. Rewriting
        // its metadata job link would itself create another edit to validate.
        const body =
          managedEdit && !remainingUpdates.length
            ? pull.body
            : deliveryBody(
                pull,
                configuration,
                evidence.validation,
                validate,
                remainingUpdates,
              );
        if (body !== pull.body) {
          const priorEdit = await prRevision(connection, pull);
          await checkReview(pull, carried, configuration);
          const beforeEdit = await live();
          if (
            (await pullDestination(connection, beforeEdit)).base !==
            destination.base
          )
            break;
          const verifiedBeforeEdit = await prRevision(connection, beforeEdit);
          if (
            verifiedBeforeEdit.id !== priorEdit.id ||
            verifiedBeforeEdit.count !== priorEdit.count
          )
            stop(
              "owner",
              "The PR description was edited concurrently. Refresh the Delivery evidence.",
            );
          const path = `/repos/${repository}/pulls/${number}`;
          const edited = await attempt.write("Delivery body edit", () =>
            requestData(connection, { method: "PATCH", path, body: { body } }),
          );
          if (edited?.body !== body || edited?.head?.sha !== integrated.head)
            stop(
              "owner",
              "GitHub did not confirm the requested Delivery edit on this head.",
            );
          expectedBody = body;
          pull = await live();
          const edit = await prRevision(connection, pull);
          if (
            !edit.id ||
            !edit.editor ||
            priorEdit.id === edit.id ||
            edit.count !== priorEdit.count + 1
          )
            stop(
              "owner",
              "The Delivery edit could not be tied to a single PR body revision.",
            );
          metadata = {
            edit,
            runs: new Set(evidence.validation.runs.map(({ id }) => id)),
            required: true,
          };
          written = updates.length;
          attempt.completed("Delivery body edit");
          validateDeliveryBody(pull);
          continue;
        }
        metadata = {
          edit: await prRevision(connection, pull),
          runs: new Set(),
          required: Boolean(managedEdit),
        };
        if (managedEdit) validateDeliveryBody(pull);
      }

      const verifyEdit = async (livePull) => {
        const edit = await prRevision(connection, livePull);
        if (edit.id !== metadata.edit.id || edit.count !== metadata.edit.count)
          stop(
            "owner",
            "The verified Delivery body was edited again. Refresh its metadata evidence.",
          );
      };
      await verifyEdit(pull);
      if (metadata.required) {
        const proof = await metadataEvidence(
          connection,
          evidence.validation,
          metadata.runs,
          metadata.edit,
          pull,
        );
        if (proof.state === "pending") {
          await attempt.pause();
          continue;
        }
        if (proof.state === "unavailable")
          stop(
            "owner",
            "PR metadata settled without proof of the current Delivery body. Verify the trusted edit validation before retrying.",
            proof.link,
          );
      }
      attempt.completed("PR metadata validated");

      const outcome = await mergePull(number, integrated.head, connection, {
        expectedBody,
        expectedTitle,
        expectedRevision: configuration.revision,
        classifyRefusal: true,
        verify: (currentPull) =>
          checkReview(currentPull, carried, configuration),
        verifyFinal: verifyEdit,
        write: (operation) => attempt.write("squash merge", operation),
      });
      if (outcome.kind === "merged") {
        attempt.completed("squash merge confirmed");
        return outcome.detail;
      }
      if (outcome.kind === "pending") {
        await attempt.pause();
        continue;
      }
      if (outcome.kind === "stale") break;
      mergeStop(outcome);
    }

    await refreshAdvanced();
  }
}
