# Accept mode

Review the exact contract independently. If this session wrote or published
it, refuse without posting and return the link for another session.

1. Check [publication mode](SKILL.md#publication-mode) and wait for the
   validator's notice matching the selected revision. If none arrives, report
   the missing notice to the owner and stop.
2. [Review the contract](SKILL.md#review-a-contract) against the full issue,
   code and evidence. Check any reservation of owner review before merge,
   even if it first arises here. Require the designation in the contract
   and its dated source in the notes. Include either omission in the verdict.
3. Post one separate verdict comment for this revision, pass or fail,
   before correction or readiness. Lead with the verdict. Include
   `**Verdict:**` holds or does not hold, `**Revision:**` the exact `sha256:`,
   and `**Findings:**` one bullet per finding with evidence, including live
   check results. End with the triage footer under
   `.repo-standards/rules/comments.md#disclaimers`.
4. On failure, return settled corrections and their sources to the writer.
   Route questions under [Waiting and closing](SKILL.md#waiting-and-closing).
   Restart at step 1 after any revision change. Only grant a holding revision.

## Grant readiness

1. Recheck the notice and restart review if the revision changed. For
   owner-only work, apply `state:owner` through the tracker with a note
   naming what's needed and stop. For agent work follow Readiness in the
   planning rules and Readiness roles and Native blockers in the GitHub
   rules. Add a native blocker for each open prerequisite and stop if a link
   fails. Check that each open issue the specification supersedes has a fate.
2. Where factory rules apply, check Skipped work and Parent readiness.
   Include `factory:skip` where required. For work needing a model, weigh
   the suggestion under Model selection and choose one label with a reason
   citing the guidance.
3. If credentials lack authority or factory rules exclude pickup on that
   account, stop before granting. Give the owner or authorized person the
   links, reviewed revision, proposed labels and blockers. Report that
   factory work hasn't started.
4. Keep a matching model label or remove conflicts. Run the bundled command
   in the foreground with Node.js 24 or 26, the current `gh` credential and
   a caller timeout. Supply the issue number, reviewed revision and
   applicable model and skip labels.

   ```sh
   node <skill-directory>/ready.mjs <issue> <sha256:reviewed-revision> [companion-label ...] [--repo owner/name]
   ```

   Exit 0 confirms the grantor and revision. On exit 1 follow the diagnostic.
   For a stale grant, remove the old `state:ready` and review the current
   notice before retrying. A live stop can hold a confirmed grant. Resolve
   it before clearing it.
   Repeat the command to check a grant, attach missing companions or renew
   parent readiness after the latest ticket link appears in the timeline.
   Never bypass the command by applying readiness manually.

5. Report accepted links, grants,
   labels, blockers and every inference for veto.
