# Skill maintenance

Edit the owned copy under `.agents/skills/` or the setup file under
`docs/agents/`. Follow [skill mechanics](../../.agents/skills/writing-for-agents/SKILL-MECHANICS.md).
Keep [upstream-bases.json](../../upstream-bases.json) current. Use a null
skill entry for original work and a null edits field for an unchanged base.
Keep upstream credits and license text intact when rendering provenance.

```sh
node scripts/upstream-bases.mjs write
node scripts/upstream-bases.mjs check
node scripts/skill-dependencies.mjs check
node scripts/read-set.mjs compare origin/main --description "$pr_body_file"
```

For command changes [regenerate and test the runtime](../usage/install-skills.md#what-a-skill-needs-on-its-own).
Run [exercises](skill-exercises.md) for changed behavior.

Set the comparison ref to the actual PR base. Justify byte growth with a
meaningful `Read set: <reason>` line in Merge Danger. Omit `--description`
to inspect totals. A reason cannot waive a word ceiling. Remove a
[frozen exception](../../scripts/skill-word-exceptions.json) when the file
fits or disappears. Never raise an allowance.

## Take an upstream release

Use one reconciliation ticket per release. Keep the current base in place
until the merge finishes.

1. Check out the exact proposed commit separately. Compare the license,
   plugin manifest and all skills against the recorded commit. Review new
   promoted skills against the [selection decision](../adr/0028-own-every-workflow-skill-reconciled-with-its-upstream-base.md).
2. Stage the next snapshot outside this checkout. Copy whole selected
   directories, retained bases and setup seeds at their upstream paths,
   plus the license and plugin manifest. Set `UPSTREAM.json` to the exact
   repository, tag and commit. Use the
   [snapshot fixture](../../test/fixtures/mattpocock-v1.3.1.json) to check
   the selection. Verify copied bytes against the independent checkout.
3. Preview and apply the three-way merge.

```sh
node scripts/upstream-bases.mjs reconcile "$next_snapshot" --dry-run
node scripts/upstream-bases.mjs reconcile "$next_snapshot"
```

4. Exit 1 requires fixing the invocation or snapshot. On 2 resolve every
   reported conflict, including missing bases and credit changes that may
   leave no conflict markers. Review clean merges too.
5. Replace the base with the unmodified snapshot. Update the shared identity
   and edit summaries, then rerun the checks above. Regenerate the fixture's
   per-file hashes for **all** promoted files from the independent checkout.
   Rename it and update references for the new tag. Run
   `node --test test/upstream-bases.test.mjs test/repository-conformance.test.mjs`.
   Report ceiling changes in the PR.
