# Lead messages with the outcome

Put the state or verdict and any action for a person first in
[agent comments](../../.agents/skills/comment/SKILL.md). Notification
previews can show just one line. Leading with a disclosure hides the
decision, and collapsing a question with the evidence hides who must act.

In PR reviews, put the verdict on its own line so the reasoning has room
outside GitHub's narrow table columns. Use a table only for findings.
The disclosure footer ties the round to the full SHA of the reviewed head.

Post new reviews with the [current template](../../.agents/skills/babysit/review-outcome.mjs).
Keep support for reading the previous five-line format for one release
so `babysit` can still recognize reviews on open PRs after an update.
