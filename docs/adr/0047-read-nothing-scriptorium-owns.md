# Separate Canon and Scriptorium contracts

Ship repository conventions and factory configuration in Canon. Release
the host independently. Keep run kinds and label mappings explicit so the
host can serve repositories with other conventions. Scriptorium owns model
resolution and run reports. Canon owns contract evidence, including the
writer line and attestations. Hosts can use Canon's installed helpers.
Copying parsers in both directions couples releases even when neither
product imports the other.

The [Canon label roles](../../guidance/factory-workflow.md#canon-label-roles)
check validates optional repository policy. Two commands still read
`.scriptorium/config.json`. Merge reads the hold and skip labels. Readiness
reads the ready label and model prefix. Before switching either command to
Canon's policy, [verify the label mappings](../usage/adopt-repo-canon.md#adopt-the-label-role-bridge-before-switching).
A mismatch could bypass an active hold.

The [temporary detector](../../.agents/skills/babysit/platform.mjs) distinguishes
unmigrated repositories from those with no factory configuration. Remove
`legacyFactoryInputPresent` once all supported repositories have migrated
or other trusted evidence can make that distinction.
