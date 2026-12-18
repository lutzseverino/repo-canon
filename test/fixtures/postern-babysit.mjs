import { readFileSync, writeFileSync } from "node:fs";
import { connect } from "../../vendor/postern/postern.mjs";

const fixtureCreatedAt = "2026-12-03T09:00:00Z";

// The actual published adapter runs against an injected fetch transport. Each
// request reads current fixture state, including a head changed during merge.
export function fixtureFetch(statePath = process.env.FAKE_GH_STATE) {
  return async (input, options = {}) => {
    const state = JSON.parse(readFileSync(statePath, "utf8"));
    const url = new URL(input);
    const path = url.pathname;
    const body = options.body ? JSON.parse(options.body) : null;
    const json = (data, status = 200, headers = {}) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { "content-type": "application/json", ...headers },
      });
    const save = () => writeFileSync(statePath, JSON.stringify(state));
    if (state.traceDestinations) {
      const repository =
        path === "/graphql"
          ? `${body.variables.owner}/${body.variables.name}`
          : /^\/repos\/([^/]+\/[^/]+)/.exec(path)?.[1];
      state.destinations = [...(state.destinations ?? []), repository];
      save();
      if (repository !== state.repository)
        return json({ message: "Wrong destination repository" }, 404);
    }
    if (state.traceRequests) {
      state.requests = [
        ...(state.requests ?? []),
        `${options.method ?? "GET"} ${path}`,
      ];
      save();
    }
    if (state.fail) return json({ message: "Server Error" }, 502);
    const connection = (nodes) => ({
      nodes,
      pageInfo: { hasNextPage: false, endCursor: null },
    });
    if (path === "/user")
      return json({ type: "User", login: state.viewerLogin ?? "merge-agent" });
    if (/\/repos\/[^/]+\/[^/]+$/.test(path))
      return json({
        default_branch: state.defaultBranch ?? "main",
        private: state.private ?? false,
        owner: {
          type: state.repositoryOwnerType ?? "User",
          login: state.repositoryOwnerLogin ?? path.split("/")[2],
        },
      });
    const planMessage = "Upgrade to GitHub Pro or make this repository public";
    if (path.endsWith("/rulesets")) {
      if (state.rulesetsStatus)
        return json(
          { message: state.rulesetsMessage ?? "rulesets read failed" },
          state.rulesetsStatus,
        );
      return state.planRulesets
        ? json({ message: planMessage }, 403)
        : json([]);
    }
    if (/\/rules\/branches\//.test(path)) {
      if (state.planBranchRules ?? state.planRulesets)
        return json({ message: planMessage }, 403);
      if (state.failFreshness === "network")
        throw new TypeError("fetch failed: network unreachable");
      if (state.failFreshness)
        return json(
          { message: state.freshnessMessage ?? "freshness read failed" },
          state.failFreshness,
        );
      return json(
        state.rules ?? [
          {
            type: "required_status_checks",
            ruleset_id: 50,
            parameters: {
              strict_required_status_checks_policy: state.strict ?? true,
              required_status_checks: [{ context: "CI" }],
            },
          },
        ],
      );
    }
    if (path.endsWith("/rulesets/50")) {
      if (state.rulesetStatus)
        return json({ message: "ruleset read failed" }, state.rulesetStatus);
      return json(
        Object.hasOwn(state, "rulesetDetail")
          ? state.rulesetDetail
          : { id: 50, current_user_can_bypass: "never" },
      );
    }
    if (/\/branches\/[^/]+\/protection$/.test(path)) {
      if (state.planProtection) return json({ message: planMessage }, 403);
      if (state.protectionStatus)
        return json(
          { message: state.protectionMessage ?? "protection read failed" },
          state.protectionStatus,
        );
      return state.protection
        ? json(state.protection)
        : json({ message: "Branch not protected" }, 404);
    }
    if (path.includes("/actions/variables/"))
      throw new Error(`Unexpected repository variable request: ${path}`);
    if (path.includes("/contents/.github/workflows/pr-metadata.yml")) {
      if (state.workflowStatus)
        return json(
          { message: state.workflowMessage ?? "workflow unreadable" },
          state.workflowStatus,
        );
      return json(
        state.workflowResponse ?? {
          type: "file",
          path: ".github/workflows/pr-metadata.yml",
        },
      );
    }
    if (/\/compare\//.test(path)) {
      const stale =
        state.stale ||
        (state.testedBase ?? "b".repeat(40)) !==
          (state.defaultRevision ?? "b".repeat(40));
      return json(
        state.comparison ?? {
          status: stale ? "diverged" : "ahead",
          behind_by: stale ? 1 : 0,
          merge_base_commit: {
            sha: state.mergeBase ?? state.testedBase ?? "b".repeat(40),
          },
        },
      );
    }
    // Declared deletions: trees and changed files by revision and PR.
    const tree = /\/git\/trees\/([0-9a-f]{40})$/.exec(path);
    if (tree) {
      if (state.failTree)
        return json({ message: "tree read failed" }, state.failTree);
      return json({
        sha: tree[1],
        truncated: state.truncatedTree ?? false,
        tree: Object.keys(state.files?.[tree[1]] ?? {}).map((path) => ({
          path,
          type: "blob",
        })),
      });
    }
    if (/\/pulls\/\d+\/files$/.test(path))
      return json(state.changedFiles ?? []);
    if (path.endsWith("/issues")) {
      if (state.failReleasePulls)
        return json(
          { message: "release PR read failed" },
          state.failReleasePulls,
        );
      if (state.releaseIssuesResponse) return json(state.releaseIssuesResponse);
      if (state.releaseIssuePages) {
        const index = Number(url.searchParams.get("page") ?? 1) - 1;
        const next = new URL(url);
        next.searchParams.set("page", String(index + 2));
        return json(
          state.releaseIssuePages[index],
          200,
          index + 1 < state.releaseIssuePages.length
            ? { link: `<${next}>; rel="next"` }
            : {},
        );
      }
      const label = url.searchParams.get("labels");
      return json(
        (state.releaseIssues ?? []).filter(
          (issue) => issue.state === "open" && issue.labels.includes(label),
        ),
      );
    }
    if (path === "/graphql") {
      if (body.query.includes("BabysitDeliveryRevision")) {
        const edit = state.bodyEdit;
        return json({
          data: {
            repository: {
              pullRequest: {
                headRefOid: state.head,
                body: state.body,
                title: state.title ?? "fix: fixture title",
                isDraft: state.isDraft ?? false,
                createdAt: state.createdAt ?? fixtureCreatedAt,
                includesCreatedEdit:
                  state.priorBodyEdits?.some(
                    ({ id }) => id === "ORIGINAL_BODY",
                  ) ?? false,
                lastEditedAt: edit?.editedAt ?? null,
                editor: edit ? (state.bodyEditor ?? null) : null,
                userContentEdits: {
                  totalCount: edit?.count ?? 0,
                  nodes:
                    edit && state.editInterruption === "unverifiable"
                      ? []
                      : edit
                        ? [edit, ...(state.priorBodyEdits ?? []).slice(0, 1)]
                        : [],
                },
              },
            },
          },
        });
      }
      if (body.query.includes("BabysitPullDestination")) {
        if (state.pullDestinationErrors)
          return json({ errors: state.pullDestinationErrors });
        if (state.failPullDestination)
          return json(
            { message: "destination read refused" },
            state.failPullDestination,
          );
        return json({
          data: {
            repository: {
              pullRequest: {
                id: "PR_12",
                headRefOid: state.head,
                baseRef: {
                  name: state.baseBranch ?? "main",
                  target: { __typename: "Commit", oid: state.baseCommit },
                },
              },
            },
          },
        });
      }
      if (body.query.includes("BabysitClosingContracts")) {
        if (state.failContracts)
          return json({ message: "contract read failed" }, state.failContracts);
        return json({
          data: {
            repository: {
              pullRequest: {
                closingIssuesReferences: connection(
                  (state.closes ?? []).map((number) => ({
                    number,
                    body: state.bodies?.[number] ?? "",
                    repository: {
                      nameWithOwner:
                        state.closingRepositories?.[number] ??
                        state.repository ??
                        "example/repository",
                    },
                  })),
                ),
              },
            },
          },
        });
      }
      if (body.query.includes("BabysitOpenContracts"))
        return json({
          data: {
            repository: {
              issues: connection(
                Object.entries(state.bodies ?? {}).map(([number, body]) => ({
                  number: Number(number),
                  body,
                })),
              ),
            },
          },
        });
      if (
        body.query.includes("query PinnedFiles(") &&
        "rules0" in body.variables
      ) {
        const revision = body.variables.revision;
        return json({
          data: {
            repository: {
              commit: { __typename: "Commit", oid: revision },
              ...Object.fromEntries(
                Object.entries(body.variables)
                  .filter(([key]) => key.startsWith("rules"))
                  .map(([key, expression]) => [
                    key,
                    {
                      __typename: "Blob",
                      isTruncated: false,
                      text: state.files[revision][
                        expression.slice(revision.length + 1)
                      ],
                    },
                  ]),
              ),
            },
          },
        });
      }
      if (body.query.includes("closingIssuesReferences")) {
        if (state.failOwnerGates)
          return json({ message: "gate read failed" }, state.failOwnerGates);
        const labels = (names) => connection(names.map((name) => ({ name })));
        return json(
          state.ownerGatesResponse ?? {
            data: {
              repository: {
                pullRequest: {
                  labels: labels(state.labels ?? []),
                  closingIssuesReferences: connection(
                    (state.closes ?? []).map((number) => ({
                      number,
                      repository: {
                        nameWithOwner:
                          state.closingRepositories?.[number] ??
                          state.repository ??
                          "example/repository",
                      },
                      labels: labels(state.issues?.[number] ?? []),
                    })),
                  ),
                },
              },
            },
          },
        );
      }
      if (
        body.query.includes("query PinnedFiles(") &&
        "factory" in body.variables
      ) {
        if (state.afterReleaseHold) {
          Object.assign(state, state.afterReleaseHold);
          delete state.afterReleaseHold;
          save();
        }
        if (state.failFactoryConfiguration)
          return json(
            { message: "factory configuration read failed" },
            state.failFactoryConfiguration,
          );
        const revision = body.variables.revision;
        const configuration =
          body.variables.factory === `${revision}:.factory/config.json`
            ? state.legacyFactoryConfiguration
            : (state.factorySnapshots?.[revision] ??
              state.factoryConfiguration);
        if (state.traceReviewConfiguration) {
          state.configurationReads = [
            ...(state.configurationReads ?? []),
            { kind: "factory", ...body.variables },
          ];
          save();
        }
        return json(
          state.factoryConfigurationResponse ?? {
            data: {
              repository: {
                commit: { __typename: "Commit", oid: revision },
                factory:
                  configuration == null
                    ? null
                    : {
                        __typename: "Blob",
                        isTruncated: false,
                        text:
                          typeof configuration === "string"
                            ? configuration
                            : JSON.stringify(configuration),
                      },
              },
            },
          },
        );
      }
      if (body.query.includes("PinnedFilesRevision")) {
        const requestedRepository = `${body.variables.owner}/${body.variables.name}`;
        if (state.traceReviewConfiguration) {
          state.configurationReads = [
            ...(state.configurationReads ?? []),
            { kind: "revision", ...body.variables },
          ];
          save();
        }
        if (state.failReviewRevision)
          return json({ message: "read refused" }, state.failReviewRevision);
        return json(
          state.reviewRevisionResponse ?? {
            data: {
              repository: {
                nameWithOwner:
                  state.linkedRepositories?.[requestedRepository] ??
                  state.repository ??
                  "example/repository",
                defaultBranchRef: {
                  name: state.defaultBranch ?? "main",
                  target: {
                    __typename: "Commit",
                    oid: state.defaultRevision ?? "b".repeat(40),
                  },
                },
              },
            },
          },
        );
      }
      if (body.query.includes("query PinnedFiles(")) {
        const revision = body.variables.revision;
        const config =
          state.reviewSnapshots?.[revision] ?? state.reviewConfiguration ?? {};
        const blob = (value) =>
          value == null
            ? null
            : {
                __typename: "Blob",
                isTruncated: false,
                text: typeof value === "string" ? value : JSON.stringify(value),
              };
        if (state.traceReviewConfiguration) {
          state.configurationReads = [
            ...(state.configurationReads ?? []),
            { kind: "files", ...body.variables },
          ];
        }
        if (state.moveDefaultTo) state.defaultRevision = state.moveDefaultTo;
        if (state.traceReviewConfiguration || state.moveDefaultTo) save();
        if (state.failReviewFiles)
          return json({ message: "read refused" }, state.failReviewFiles);
        return json(
          state.reviewFilesResponse ?? {
            data: {
              repository: {
                commit: { __typename: "Commit", oid: revision },
                selection: blob(
                  Object.hasOwn(config, "selection")
                    ? config.selection
                    : (state.runnerSelection ??
                        (state.runnerAccount === undefined
                          ? null
                          : `platform: github\naccounts:\n  runner: "${state.runnerAccount}"\n`)),
                ),
                policy: blob(config.policy),
                reviewer: blob(config.reviewer),
                contractSources: blob(config.contractSources),
                requiredChecks: blob(
                  Object.hasOwn(config, "requiredChecks")
                    ? config.requiredChecks
                    : Object.hasOwn(state, "requiredChecks")
                      ? state.requiredChecks
                      : { version: 1, checks: ["CI"] },
                ),
              },
            },
          },
        );
      }
      if (body.query.includes("PosternMergeQueue"))
        return json({
          data: {
            repository: {
              pullRequest: {
                isMergeQueueEnabled: state.isMergeQueueEnabled ?? false,
              },
            },
          },
        });
      if (/(?:Babysit|Postern)ReviewThreads/.test(body.query)) {
        if (state.failThreads)
          return json({ message: "thread read refused" }, state.failThreads);
        if (state.afterThreads) {
          Object.assign(state, state.afterThreads);
          delete state.afterThreads;
          save();
        }
        const index =
          body.variables.after === null ? 0 : Number(body.variables.after);
        const threadPages = state.threadPages ?? [state.threads ?? []];
        if (state.failThreadPage === index)
          return json({ errors: [{ message: "thread page failed" }] });
        const page = connection(threadPages[index]);
        page.pageInfo = {
          hasNextPage: index + 1 < threadPages.length,
          endCursor: String(index + 1),
        };
        return json(
          state.threadsResponse ?? {
            data: { repository: { pullRequest: { reviewThreads: page } } },
          },
        );
      }
      if (body.query.includes("BabysitChecks")) {
        const index =
          body.variables.after === null ? 0 : Number(body.variables.after);
        if (state.failCheckPage === index)
          return json({ errors: [{ message: "check page failed" }] });
        if (state.failChecks)
          return json({ message: "check read refused" }, state.failChecks);
        const checks = state.checkPages
          ? state.checkPages[index]
          : state.checksByHead
            ? (state.checksByHead[body.variables.head] ?? [])
            : (state.checks ?? []);
        if (state.afterChecks) {
          Object.assign(state, state.afterChecks);
          delete state.afterChecks;
          save();
        }
        const page = connection(checks);
        if (state.checkPages)
          page.pageInfo = {
            hasNextPage: index + 1 < state.checkPages.length,
            endCursor: String(index + 1),
          };
        return json(
          state.checksResponse ?? {
            data: {
              repository: {
                object: {
                  statusCheckRollup: { contexts: page },
                },
              },
            },
          },
        );
      }
      const pull = {
        number: 12,
        fullDatabaseId: "120",
        id: "PR_12",
        url: "https://github.com/example/repository/pull/12",
        state: state.pullRequestState ?? "OPEN",
        title: state.title ?? "fix: fixture title",
        body: state.body ?? "",
        author:
          state.author === null
            ? null
            : { __typename: "User", login: state.author ?? "owner" },
        createdAt: state.createdAt ?? "2026-10-11T05:00:00Z",
        isDraft: state.isDraft ?? false,
        headRefName: state.branch ?? "fixture",
        headRefOid: state.head,
        baseRefName: state.baseBranch ?? "main",
        isCrossRepository: state.crossRepository ?? false,
        repository: { nameWithOwner: state.repository ?? "example/repository" },
      };
      return json({ data: { repository: { pullRequest: pull } } });
    }
    const issueNumber = /\/issues\/(\d+)$/.exec(path)?.[1];
    if (issueNumber) {
      const contract = state.linkedIssues?.[path];
      return json({
        body: contract?.body ?? state.bodies?.[issueNumber] ?? "",
        labels: (contract?.labels ?? state.issues?.[issueNumber] ?? []).map(
          (name) => ({ name }),
        ),
      });
    }
    if (/\/pulls\/\d+$/.test(path) && options.method === "PATCH") {
      if (state.editStatus)
        return json({ message: "Body edit refused" }, state.editStatus);
      state.body = body.body;
      // GitHub records the unedited original body as its own revision, dated
      // at creation, when the body is first edited.
      const prior = state.bodyEdit ?? {
        id: "ORIGINAL_BODY",
        count: 1,
        deletedAt: null,
        editedAt: state.createdAt ?? fixtureCreatedAt,
      };
      const count = prior.count + 1;
      state.priorBodyEdits = [prior, ...(state.priorBodyEdits ?? [])];
      state.bodyEdit = {
        id: `EDIT_${count}`,
        count,
        deletedAt: null,
        editedAt:
          state.bodyEditedAt ??
          new Date(Date.UTC(2026, 11, 3, 10, count)).toISOString(),
      };
      save();
      return json({ body: state.body, head: { sha: state.head } });
    }
    if (/\/pulls\/\d+$/.test(path))
      return json(
        state.pullDetails ?? {
          head: {
            sha: state.head,
            ref: state.branch ?? "fixture",
            repo: {
              full_name:
                state.headRepository ??
                state.repository ??
                "example/repository",
            },
          },
          base: { sha: state.baseCommit ?? "b".repeat(40) },
        },
      );
    if (path.endsWith("/merge")) {
      state.merge = {
        body: body.commit_message,
        title: body.commit_title,
        expectedHead: body.sha,
        method: body.merge_method,
      };
      if (state.advanceBaseOnMerge)
        state.defaultRevision = state.advanceBaseOnMerge;
      if (state.mergeStatus) {
        save();
        return json({ message: "merge refused" }, state.mergeStatus);
      }
      // Model GitHub's strict required-check guard at the merge boundary,
      // independently of the helper's earlier comparison.
      if (
        (state.strict ?? true) &&
        (state.testedBase ?? "b".repeat(40)) !==
          (state.defaultRevision ?? "b".repeat(40))
      ) {
        save();
        return json(
          {
            message:
              "Base branch was modified. Review and try the merge again.",
          },
          405,
        );
      }
      if (state.mergeChecks && state.mergeChecks !== "success") {
        save();
        return json(
          { message: "Required status check CI is not successful." },
          405,
        );
      }
      if (state.mergeHead) state.head = state.mergeHead;
      if (!state.mergeHead && !state.mergeFail)
        state.pullRequestState = state.mergeState ?? "MERGED";
      save();
      if (state.mergeHead || state.mergeFail)
        return json({ message: "merge refused" }, 409);
      if (state.pullRequestState === "MERGED") {
        state.defaultRevision = "c".repeat(40);
        save();
      }
      return json({
        merged: state.pullRequestState === "MERGED",
        sha: "c".repeat(40),
      });
    }
    if (path.endsWith("/activity")) {
      const read = state.activityReads ?? 0;
      if (
        state.recordAfter !== undefined ||
        state.failActivityReads !== undefined
      ) {
        state.activityReads = read + 1;
        save();
      }
      if (state.failActivity || read < state.failActivityReads)
        return json(
          { message: "Activity read failed" },
          state.activityStatus ?? 502,
        );
      return json(
        state.pushedAt && read >= (state.recordAfter ?? 0)
          ? [{ after: state.head, timestamp: state.pushedAt }]
          : [],
      );
    }
    if (/\/commits\/[^/]+$/.test(path))
      return json({ commit: { committer: { date: state.committedAt } } });
    const attempt = /\/actions\/runs\/(\d+)\/attempts\/(\d+)\/jobs$/.exec(path);
    if (attempt) {
      const responses = state.attemptJobs?.[`${attempt[1]}/${attempt[2]}`];
      const page = Number(url.searchParams.get("page") ?? "1");
      const response = responses?.[page - 1];
      if (!response) return json({ message: "attempt jobs missing" }, 404);
      const next = new URL(url);
      next.searchParams.set("page", String(page + 1));
      return json(
        response.body,
        response.status,
        page < responses.length ? { link: `<${next.href}>; rel="next"` } : {},
      );
    }
    if (path.endsWith("/actions/runs")) {
      if (state.failRuns)
        return json({ message: "runs refused" }, state.failRuns);
      return json(
        state.runsResponse ?? {
          total_count: (state.runs ?? []).length,
          workflow_runs: state.runs ?? [],
        },
      );
    }
    let values;
    if (/\/issues\/\d+\/timeline$/.test(path)) {
      if (state.failTimeline)
        return json({ message: "timeline read failed" }, state.failTimeline);
      values = state.timelinePages ?? [state.timeline ?? []];
    } else if (path.endsWith("/reviews")) {
      if (options.method === "POST") {
        const created = {
          id: 100 + (state.reviews?.length ?? 0),
          user: { login: "agent" },
          state: "COMMENTED",
          commit_id: body.commit_id,
          submitted_at: "2026-12-03T10:01:00Z",
          body: body.body,
        };
        state.reviews = [...(state.reviews ?? []), created];
        save();
        return json(created, 200);
      }
      if (state.rejectReviewReads)
        return json({ message: "unexpected review read" }, 500);
      values = state.reviewPages ?? [state.reviews ?? []];
      values = values.map((page) =>
        page.map((review, index) => ({
          id: index + 1,
          submitted_at: "2026-10-11T05:40:00Z",
          ...review,
          user: review.user ? { type: "User", ...review.user } : null,
        })),
      );
    } else if (/\/pulls\/\d+\/comments$/.test(path)) {
      if (state.rejectReviewReads)
        return json({ message: "unexpected review comment read" }, 500);
      values = state.reviewCommentPages ?? [state.reviewComments ?? []];
    } else if (/\/issues\/\d+\/comments$/.test(path)) {
      if (options.method === "POST") {
        const comment = {
          login: "agent",
          createdAt: new Date().toISOString(),
          body: body.body,
        };
        state.comments = [...(state.comments ?? []), comment];
        state.emitted = [...(state.emitted ?? []), body.body];
        save();
        return json({ id: state.comments.length, body: body.body }, 201);
      }
      values = [
        (
          state.linkedIssues?.[path.replace(/\/comments$/, "")]?.comments ??
          state.issueComments?.[/\/issues\/(\d+)/.exec(path)[1]] ??
          state.comments ??
          []
        ).map(({ login, createdAt, updatedAt, body, association }, index) => ({
          id: index + 1,
          node_id: `COMMENT_${index + 1}`,
          html_url: `https://github.com/example/repository/pull/12#issuecomment-${index + 1}`,
          user: { login, type: "User" },
          created_at: createdAt,
          updated_at: updatedAt ?? createdAt,
          author_association: association,
          body,
        })),
      ];
    }
    if (values) {
      const page = Number(url.searchParams.get("page") ?? 1);
      const next = new URL(url);
      next.searchParams.set("page", String(page + 1));
      return json(
        values[page - 1] ?? [],
        200,
        page < values.length ? { link: `<${next}>; rel="next"` } : {},
      );
    }
    return json({ message: `Unhandled fixture request ${path}` }, 404);
  };
}

export function fixtureConnection(connectTo = connect) {
  return connectTo("https://github.com/example/repository", {
    credential: "fixture-credential",
    fetch: fixtureFetch(),
  });
}
