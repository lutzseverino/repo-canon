# Make the validator's posted result the only contract decision

Repo Canon's validator alone selects the contract and judges readiness
authority. Consumers of the [v5 verdict](../development/issue-contract-v5.md)
authenticate the publisher and compare the decision with live facts.
They keep their own execution gates. Independent Markdown and role checks
can disagree silently, leaving a ticket accepted on the issue and blocked
at pickup with no visible explanation.

Keep the grant separate from validity and live stops. Replacing readiness
on every stop required either another review or a bot to restore a label,
making the result depend on event order. A grant tied to one application
and source edit can survive a temporary hold without authorizing changed
work. The validator need never reconcile labels.
