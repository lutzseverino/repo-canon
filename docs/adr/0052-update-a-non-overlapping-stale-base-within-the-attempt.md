# Update a non-overlapping stale base within the attempt

Bound repeated base updates inside one delivery attempt. Relying on relaunch
would reset the count and could retry forever on a busy branch. After the
first update require disjoint paths and a clean merge. A clean merge alone
can still change a file under review.

Carry completed review only with [unchanged patch evidence](../../.agents/skills/babysit/BRANCH-UPDATE.md).
The patch can stay identical while the integrated behavior changes, so
checks and designated owner approval still belong to the replacement head.
