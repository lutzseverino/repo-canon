# Read nothing Scriptorium owns

Status: accepted (2026-11-13); amends
[ADR 0033](0033-give-every-value-one-value-owner.md): Scriptorium, not Repo
Canon, supplies the schema and check of the repository model policy it reads.

Repo Canon's intended delivery boundary leaves Scriptorium-owned formats to
Scriptorium. The issue-contract validator reads a contract from its own
sections and ignores the factory's frame. Scriptorium owns the formats of its
configuration, its repository model policy and its result footer. Repo Canon
owns the lead line, the status markers and the issue contract. It keeps its
rule for choosing a model (fit first, then narrower, then cheaper) and links Scriptorium's
documentation for resolution and diversity. Where Scriptorium needs Repo
Canon's contract protocol, it imports the issue-contract module Repo Canon
installs in a repository that adopts Repo Canon, in that one direction only.

The owner agreed on 2026-11-13: "Agreed to all", after "Be strategic,
long-term thinking, as always. And don't couple projects." (2026-11-12).
Copying another project's format had kept the coupling (two parsers, two
contract texts, lockstep merge and release orders) without a seam a test could
cross.

## Choosing and hand-launch authority amendment

The owner's 2026-12-02 approvals in
[Scriptorium #333](https://github.com/lutzseverino/scriptorium/issues/333)
retain Repo Canon's choosing and hand-launch authority guidance while leaving
resolution, fallback and diversity mechanisms and formats with Scriptorium.
[Scriptorium v5.0.0](https://github.com/lutzseverino/scriptorium/releases/tag/scriptorium-v5.0.0)
is the verified release carrying that policy; the
[Model selection rules](../../rules/factory-workflow.md#model-selection) link
its resolution documentation and hand-launch limits.

[#1031's recorded rescope](https://github.com/lutzseverino/repo-canon/issues/1031#issuecomment-7332453271)
preserves its already-landed choosing order and retires its unconditional
labelled hand-launch substitution rule.
[#1373](https://github.com/lutzseverino/repo-canon/issues/1373) carries the
remaining release-aligned guidance delta. This amendment preserves
[#1062's completed deletion](https://github.com/lutzseverino/repo-canon/issues/1062):
it restores neither resolution mechanics nor choosing tables or examples.

## Label-role transition

Canon owns the standard repository-hold, release-hold and model-companion
roles and their schema. Each repository owns its optional custom names,
custom model prefix or explicit role disablement. Scriptorium keeps its own
configuration and execution policy.
[Accepted policy amendment](https://github.com/lutzseverino/repo-canon/issues/1338)
[Factory role defaults and applicability](../../rules/factory-workflow.md#canon-label-roles)

The R1 bridge ships these rules, validates the optional declaration and
introduces a disconnected detector. Merge and readiness keep their existing
Scriptorium readers for R1 delivery. After Repo Canon merges the bridge
adoption, both consumers switch to trusted Canon policy and remove those
readers. During the switch the temporary detector reads only tree metadata
at the trusted revision to distinguish an unmigrated legacy input from
verified absence. The detector retires once supported destinations have
migrated or equivalent trusted applicability evidence replaces it.
[Switch ticket](https://github.com/lutzseverino/repo-canon/issues/1333)

## Considered options

- One Repo Canon reader module for Scriptorium's configuration, tested against
  its schema: rejected, because it keeps Repo Canon parsing a format it does
  not own.
- Each owner publishing a module the other vendors: rejected, because Repo
  Canon's scripts need only label names Repo Canon already defines, and
  vendoring in both directions would make a cycle.

## Consequences

- The deferred seam "Scriptorium configuration reads" and its markers go with
  the two label-policy readers at the switch. Validator identity and
  provenance remain under [#1253](https://github.com/lutzseverino/repo-canon/issues/1253).
- Repo Canon's structural contract for the repository model policy, and its
  reader and check, are deleted; Scriptorium validates the file it reads.
