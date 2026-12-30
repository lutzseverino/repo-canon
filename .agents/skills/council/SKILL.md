---
name: council
description: Use only when the request names council. Repeat scored reviews with fresh reviewers until the target is reached.
disable-model-invocation: false
---

The orchestrator may suggest a council. Start only when the owner names it,
never on a factory run.

Score out of 10 against the target the owner names. Ask for it if they gave
none. Always score quality, architecture, seams and domains. The orchestrator
adds the categories that matter to this work, some from the owner's comments.

1. Give a fresh independent reviewer the current work, requirements,
   categories, scale and target. Start with a clean context. Keep earlier
   scores and reports out of the brief and the material the reviewer sees.
2. Call `review` once. Ask for a score per category. Require a reproducible
   fault for every score below target. Count a score only with the required
   evidence.
3. The orchestrator weighs the advice under the planning rules and acts on
   what it accepts. Tell the owner each score, what changed, what was declined
   and why, and where to look to judge the result.
4. Finish when every category reaches the target. Otherwise start another
   round with a new reviewer.
