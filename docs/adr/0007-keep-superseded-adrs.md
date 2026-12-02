# Keep superseded ADRs

Amend an ADR in place when the same design question persists. For a full
reversal, record the decisive reason for dropping the old approach with the
current decision. Keep a cited ADR's numbered address and title as a pointer
to the current decision or recorded fate and the last full revision. Delete
unused superseded documents and repair their links. The
[documentation rules](../../rules/documentation.md) govern retention.

Deleting a replaced ADR once removed an adopting repository's decision
record, as the [v0.4.0 specification](https://github.com/lutzseverino/repo-canon/issues/122)
records. Readers lost the reasoning behind the reversal and had no cue in
the index or the successor telling them what to look for in Git history.
Keeping every full text solved that problem at the cost of maintaining
obsolete guidance alongside current decisions. A compact pointer keeps cited
addresses useful, and putting the rejection reason with the reversal lets
readers understand the current choice before following the permalink for the
original context. A separate archive would move cited addresses and add a
second place to look for the decision.
