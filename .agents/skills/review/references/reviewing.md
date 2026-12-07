# Reviewing

Check out the head in your own checkout. Run `code-review` with the PR base
branch's merge-base as fixed point and the authoritative contract as spec.
Apply `codebase-design`'s [Ownership check](../../codebase-design/OWNERSHIP.md)
through Standards against that contract.

Before launching either axis in round 2 or later, give it the installed review
policy's three-check scope. Supply earlier open findings, the last reviewed
head's SHA, `git diff <last-reviewed-head> <current-head>` for regressions,
and realistic host or adopter input samples for checking acceptance criteria.
Use the full change only as context for those checks. Within the round's scope,
ask Spec to check the contract against its issue and recorded decisions for
contradictions, omissions, inventions or ambiguity; omit this without an issue.

Verify every finding against source, dropping invalid ones with reasons.
Name its contract's acceptance criterion by number or clause, or record
`Criterion: none`.

File observations outside the later-round scope through planning's Findings
exception, searching for existing issues first; include them as Filed rows.
In a factory run, return findings for host filing and identify each returned
finding in its Filed row; link an existing issue for a recurrence. Otherwise
route defects outside the change's responsibility through planning's ordinary
Findings rule.

For remaining in-scope findings in later rounds, compare criterion identities
against every finding in the immediately preceding round. Sort a matching
criterion as **contract** before considering its size; do not match `none`.
Keep the prior review and criterion citation with the question about what
gives way. Sort the rest as **contract**, **larger** or **small** under review
policy. Finish with every finding dropped with a reason, filed or sorted.
