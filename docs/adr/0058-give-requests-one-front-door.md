# Give requests one front door

The owner should be able to ask for work without knowing skill names or
approving a routing proposal. One small skill, [front-door](../../.agents/skills/front-door/SKILL.md),
decides how to react and is the only place that does. Agents load it from its
description, and [AGENTS.md](../../AGENTS.md) points to it. An idea the owner
floats takes the same route but doesn't approve the change. A question needs no
skill. An assigned skill or brief already supplies the route, so workers and
factory runs never use it.

A table in `AGENTS.md` was tried first. It put rules in the map that
[ADR 0042](0042-keep-agent-guidance-a-stable-map.md) keeps stable, and would
have changed with every new method. `orchestrate` couldn't own the choice
either, because a small change shouldn't load it.

A default grill delays clear changes and asks the owner to choose among
possibilities they haven't seen. Build ambitious prototypes for new work
with many directions. Grill hard-to-undo choices after any prototypes.
Research requires the owner's word "research" or an assigned brief.

All profiles install `front-door` and [orchestrate](../../.agents/skills/orchestrate/SKILL.md),
which carries larger requests through workers. It can also work directly, so the owner needs neither a workbench nor
Scriptorium. The workbench keeps its own guidance.

The skill was first called `work`. The owner renamed it on 2026-12-31 because
"work" is vague next to Workbench and workers, and retired the earlier plan
procedure and its `retro` skill the same day.

The owner delegates judgment. One independent review offers design advice
first and can propose a different approach. Both parties limit correctness
work to realistic cases. The orchestrator names declined advice, meets
written requirements or raises them with the owner, and asks before
accepting new legal terms.

This decision amends [ADR 0027](0027-give-the-workbench-its-own-profile.md),
[ADR 0042](0042-keep-agent-guidance-a-stable-map.md) and
[ADR 0055](0055-delegate-downstream-decisions-with-five-maintainer-escalations.md).
