// The contract and proof facts shared by historical results and v5.
// Wire tests read the envelopes directly, including the v5 grant lifecycle.
import { issueContractResult as read } from "../../vendor/repo-canon/validate-issue-contract.mjs";

export function contractFacts(state) {
  if (state?.format !== "repo-canon/issue-contract-state/v5") return state;
  const { contract, grant, evaluation } = state;
  const source = contract.source && {
    type: contract.source.type,
    ...(contract.source.type === "comment" ? { id: contract.source.id } : {}),
    editedAt: contract.source.edit.editedAt,
    ...(contract.source.type === "issue-body" &&
    contract.kind === "triaged Agent Brief" &&
    state.selection
      ? { editId: contract.source.edit.id }
      : {}),
  };
  return {
    ...state,
    ...contract,
    ...evaluation,
    source,
    status:
      contract.status === "invalid"
        ? "needs-attention"
        : contract.status === "absent"
          ? "no-contract"
          : grant.status === "current"
            ? "approved"
            : "awaiting-review",
    label: grant.status === "current" ? grant.application.label : null,
    reviewer: grant.status === "current" ? grant.grantor : null,
    reviewEventId: grant.status === "current" ? grant.application.id : null,
    rejectionReason: grant.reason ?? contract.rejectionReason,
  };
}

export function issueContractFacts(comments, login) {
  const { comment, state } = read(comments, login);
  return { comment, state: contractFacts(state) };
}
