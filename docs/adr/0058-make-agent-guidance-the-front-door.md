# Make agent guidance the front door

The owner should be able to ask for work without knowing skill names or
approving a routing proposal. Put that decision where every project
conversation starts, in a table that opens [AGENTS.md](../../AGENTS.md).
The table only picks the door: assigned work, a question or something to do.
How to do it belongs to `orchestrate`, which holds the only method table, so
`AGENTS.md` stays the same when a method is added. An assigned skill or brief already supplies the route. Starting another
orchestrator there would turn a factory run or delegation into a new request.

A default grill delays clear changes and asks the owner to choose among
possibilities they haven't seen. Build ambitious prototypes for new work
with many directions. Grill hard-to-undo choices after any prototypes.
Research requires the owner's word "research" or an assigned brief.

All profiles install [orchestrate](../../.agents/skills/orchestrate/SKILL.md).
It can work directly, so the owner needs neither a workbench nor
Scriptorium. The workbench keeps its own guidance. Existing plans retain
their earlier procedure.

The owner delegates judgment. One independent review offers design advice
first and can propose a different approach. Both parties limit correctness
work to realistic cases. The orchestrator names declined advice, meets
written requirements or raises them with the owner, and asks before
accepting new legal terms.

This decision amends [ADR 0027](0027-give-the-workbench-its-own-profile.md),
[ADR 0042](0042-keep-agent-guidance-a-stable-map.md) and
[ADR 0055](0055-delegate-downstream-decisions-with-five-maintainer-escalations.md).
