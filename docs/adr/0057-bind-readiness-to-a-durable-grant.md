# Bind readiness to a durable grant

Status: accepted (2026-11-25).

The issue-contract validator publishes the grant in its
[self-contained v5 verdict](../development/issue-contract-v5.md). A person
with repository admin, maintain or triage can grant readiness after the exact
revision notice. The declared factory may grant for its own authenticated
brief or an independent exact-revision review attestation under ADRs 0030 and 0053. The orchestrating agent keeps the owner account under
[ADR 0041](0041-answer-in-the-owners-place-except-reserved-decisions.md) and
logs each grant.

The grant binds its grantor, revision, selected source edit and application.
Stops, answers and unrelated relabeling keep that bond. Removing ready
withdraws the grant. A subsequent application is a new grant. The first
selected-source change permanently ends the old grant, even if the body or
discussion later restores the original text. The validator reports absent,
stale, refused and withdrawn grants distinctly.

This supersedes [ADR 0050](0050-answer-a-stop-by-applying-the-issues-next-state.md).
Its one-state rule replaced readiness with every stop, so each answer still
needed a fresh grant and kept the validator a label writer. ADR 0050 rejected
removing the stop label because a bot would have to restore readiness and the
result would depend on label-event order. A grant that stays in place needs no
restoration, and readers apply stops from live labels rather than event order.
Answer a stop by removing its label, swapping it for triage or carried, or
closing the issue. The validator makes zero label writes. This amends
[ADR 0031](0031-name-labels-by-family.md) to allow readiness beside a stop and
retire the validator's fallback, state reconciliation and closed-issue
clearing. When granting, remove triage and apply ready.

This amends
[ADR 0014](0014-name-every-factory-convention-in-configuration.md) and
[ADR 0029](0029-make-the-validators-posted-result-the-only-contract-decision.md)
for grant authority. The validator judges authority once. Readers compare the
trusted verdict with live labels, the latest ready application and the source
observation. They apply every live stop and keep Parent readiness and other
execution gates independent.

The owner approved this route in the three 2026-11-25 grill rounds and
approved the amended tickets at 21:2xZ. The rollout installs Scriptorium's
dual reader and Canon run-line emitter before Repo Canon switches its live
producer. See [#1251](https://github.com/lutzseverino/repo-canon/issues/1251)
for the decisions and merge precondition.
