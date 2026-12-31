# Route triage by the missing answer

A reproduction can show that a request times out too soon without telling
us how long to wait. If the triager guesses, a reviewer may approve code
that implements the guess perfectly.

Use [triage's inference test](../../.agents/skills/triage/SKILL.md#inference-test)
before writing a policy choice into a brief. If the answer is still open,
send the question to the orchestrator before publishing. The orchestrator
decides within the owner's delegation and asks the owner only about
[reserved decisions](../../.agents/skills/front-door/SKILL.md).
