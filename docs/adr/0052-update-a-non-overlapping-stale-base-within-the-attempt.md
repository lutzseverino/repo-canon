# Update a stale base within the attempt

Bound repeated base updates inside one delivery attempt. Relying on relaunch
would reset the count and could retry forever on a busy branch. When the base
touched the same files, review again. Even a clean merge can change a file
under review.

Carry completed review only with [unchanged patch evidence](../../.agents/skills/babysit/BRANCH-UPDATE.md).
The patch can stay identical while the integrated behavior changes, so
checks and designated owner approval still belong to the replacement head.
