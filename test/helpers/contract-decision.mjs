import { legacyContractRuntime } from "./legacy-contract-runtime.mjs";
const { decideIssueContract: legacyDecide } = legacyContractRuntime;
import { decideIssueContract as decide } from "../../vendor/repo-canon/validate-issue-contract.mjs";

// Fixed public release identity; no fixture uses the wall clock or install date.
export const seamsBoundary = {
  tag: "v99.0.0",
  commit: "c".repeat(40),
  publishedAt: "2026-11-10T00:00:00Z",
};
export const resolveBoundary = async () => seamsBoundary;
// The adapter's read when nothing a specification supersedes lacks a fate.
export function decideIssueContract(snapshot) {
  const { issue } = snapshot;
  const bodyId = snapshot.bodyRevision?.id ?? issue.node_id ?? "ISSUE_42";
  const identity = (id, editedAt) =>
    editedAt
      ? { id: `edit:${id}:${editedAt}`, editedAt }
      : { id: `created:${id}`, editedAt: null };
  const comments = (snapshot.comments ?? []).map((comment) => ({
    ...comment,
    node_id: String(comment.node_id ?? comment.id),
  }));
  const bodyEditTime = snapshot.bodyRevision?.lastEditedAt ?? null;
  const sourceEdits = {
    [bodyId]: identity(bodyId, bodyEditTime),
    ...Object.fromEntries(
      comments.map((comment) => [
        comment.node_id,
        identity(
          comment.node_id,
          comment.updated_at === comment.created_at ? null : comment.updated_at,
        ),
      ]),
    ),
    ...snapshot.sourceEdits,
  };
  return decide({
    seamsBoundary,
    supersession: { unfated: [] },
    evaluatedAt: "2026-12-01T00:00:00Z",
    ...snapshot,
    issue: { ...issue, node_id: bodyId },
    comments,
    sourceEdits,
  });
}

// Exercise legacy command journeys against the producer they shipped with.
export const decideLegacyIssueContract = (snapshot) =>
  legacyDecide({
    seamsBoundary,
    supersession: { unfated: [] },
    repositoryLabels: [],
    ...snapshot,
  });
