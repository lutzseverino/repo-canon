---
name: release
description: Use when the owner requests a release, a release is due or a brief assigns a release planning issue.
---

The planning issue is the only input. Follow the repository's procedure
for the version, gates, publication and verification, and the host's
instructions for resource limits and scheduling.

## Run the release

1. **Read the plan.** If the planning issue is missing, ask for it and
   stop. Read the whole issue, comments and native blocked-by links. Read
   `CONTRIBUTING.md` and `docs/development/release.md` or the procedure the
   guide or `docs/development/README.md` names. If there's no procedure,
   ask for the release rules on the issue and stop. Find out whether
   the procedure merges a release PR.
2. **Pin the default branch.** Fetch the remote, resolve its default
   branch and record its full head SHA before any release step. Work
   from this pin.
3. **Check holds.** Every open native blocker on the planning issue is
   a hold. If any are open, name them all in a stop note on the issue.
   Stop without merging or publishing.
4. **Follow the procedure** in order from the pin up to the release PR
   merge or, without a merge, publication. For a decision the procedure
   and contribution guide leave open, ask on the planning issue under
   Owner questions in the planning rules and stop.
5. **Recheck immediately before that merge or publication.** Fetch again.
   If the default branch moved, name the pin and new head in a stop note
   on the planning issue. Stop without merging or publishing. Repeat
   step 3. If the procedure calls for a release PR merge, merge it now.
6. **Publish and verify** as the procedure directs. Use the commit the
   release PR merge created, whose parent is the pin. After that merge,
   a new hold or branch move never stops publication. With no merge,
   publish from the pin.
7. **Record the outcome.** Keep the completed release records the procedure
   names on its release PR. Link findings under Findings in the planning
   rules.

Before each post, read the matching section of the installed `comments`
rules (Stop notes, Owner questions or Findings). Once a stop is resolved,
restart at step 1 with a fresh pin.
