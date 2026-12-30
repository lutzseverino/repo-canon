# Delegate downstream decisions with five maintainer escalation cases

[ADR 0061](0061-unify-grilling-and-repository-creation.md)
replaces the two interview paths and their separate review instructions with one grill and one call to `review`.

Status: accepted (2026-11-26); supersedes the decision boundary (the
reserved-decision list), the end of veto lists and the bundled operating model
of [ADR 0041](0041-answer-in-the-owners-place-except-reserved-decisions.md),
and [#1039 GO-D3](https://github.com/lutzseverino/repo-canon/issues/1039).
ADR 0041's plan approval and approval reuse, and `state:owner` for what only
the owner can decide, still hold. The 2026-11-19 fates recorded here
supersede [ADR 0040](0040-watch-instead-of-launching.md) and
[ADR 0046](0046-start-owner-facing-work-and-bridge-factory-gaps.md).

[ADR 0058](0058-give-requests-one-front-door.md) makes the owner's
conversation the delegated agent for work. The orchestrator decides how
to implement the approved goal and lists downstream decisions for veto
in its next update. Seek independent review from another provider where
available and disclose any missing review.

The [planning rules](../../rules/planning.md#decision-rights) retain the
five cases for a grill with the owner. Ask before accepting legal terms
the owner hasn't accepted. Acting for the owner grants no new authority.

The owner said on 2026-11-26T19:37Z: "So, I should grill and triage the things I
want to build, the ideas I have. And then you and the factory should implement
that idea in a strategic way, with code that feels right to look at. That
means, after the first grills I decide to do myself, orchestrate should take
over the rest for me." On 2026-11-26T19:55Z, "Yes to all three" approved the
five-case list, applying it immediately, and carrying it into Repo Canon.
On 2026-11-26T20:0xZ, "Agreed to all" approved the role wording and placement;
on 2026-11-26T20:01Z, "Yes, approved" approved the final revision outline.
A separate orchestrator used to be optional. Making it a role in the
conversation lets every owner delegate without installing another service.

## Consequences

- The inference test limits triage. The orchestrator answers downstream
  grills unless a reserved case requires the owner. Reuse recorded approval.
- This replaces the 2026-11-18 primarily technical delegation and its
  carve-outs, and #1217's narrower operational-authority condition. The
  recorded fates below still apply.
- Publication, independent contract acceptance, exact-revision readiness,
  credential grants and merge ownership keep their gates. Delegation never
  lets a writer accept their own contract or manufacture access.

### Recorded fates

On 2026-11-19 the owner said "yes to all" to dropping #1040, #1045 and #1048,
retiring the watch-only operating model, factory-session bridge and validated
owner-values engine. The watch-only handoff depended on a second executor for
factory gaps. Its new code and cross-project coupling would add complexity
while the gaps could close in Scriptorium itself.
[Owner decision](https://github.com/lutzseverino/repo-canon/issues/1039#issuecomment-7015801315)
· [Closing rationale](https://github.com/lutzseverino/repo-canon/issues/1040#issuecomment-7015793553)

The numbered addresses of ADRs 0040 and 0046 point here and to their original
rationales. Read the [full watch-only decision](https://github.com/lutzseverino/repo-canon/blob/9a43a08d4bf2fdb7510ce4f8272fe7c3147f7e7a/docs/adr/0040-watch-instead-of-launching.md) and
[full bridge decision](https://github.com/lutzseverino/repo-canon/blob/9a43a08d4bf2fdb7510ce4f8272fe7c3147f7e7a/docs/adr/0046-start-owner-facing-work-and-bridge-factory-gaps.md) for the load and coverage constraints that
led to those designs. The [glossary](../../GLOSSARY.md) describes the surviving
launch design, including how the owner or orchestrator handles a
factory gap through the stage's hand skill.

## Considered options

- Keep the old reserved list, including every grill and changes to the agent's
  own rules: rejected, because it escalates strategic implementation the
  owner has delegated.
- Use the triager's inference test as the agent's decision limit: rejected,
  because it sends persistent implementation choices to the owner even
  after the goal is approved.
- Keep silent about delegated decisions. The next-update list lets the
  owner inspect and veto them.
