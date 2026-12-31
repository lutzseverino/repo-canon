# Let factory triage accept its own brief

Allow a declared factory to accept its own authenticated brief for an
issue a different run or person wrote. Hand triage keeps independent
acceptance. In the factory, a separate pre-implementation session would
repeat the contract check made during PR review. The trade-off is that
a bad brief can consume an implementation run before discovery.

A direct contract needs independent review but no new brief. Accept an
[exact review attestation](../development/issue-contract-validation.md#factory-publication)
there. Publication proof establishes who wrote a brief and cannot prove
who reviewed a ticket. The account alone proves neither distinction since
two runs can share it.
