# Separate review from delivery

The owner chose this split on 2026-12-30. Advice is useful before a pull
request exists. Bundling it with edits and publication gave the reviewer
control of the response, and separate Standards and Spec agents made the
caller reconcile two assessments.

One independent `review` judges design first, then correctness, and returns
both conclusions. The [planning rule](../../rules/planning.md#review) governs
the caller's decision. A `council` repeats that method with fresh reviewers
and a score target. Only the owner can start one. These methods ship in
every profile.

`babysit` owns the pull request from draft through merge. It asks for advice,
decides, fixes or hands back, and posts the outcome. Later rounds verify a
bounded change. The round command gives the next step from live evidence.
It shares the delivery modules directly, removing a copied runtime.

Keep the factory's three run kinds. Change the configured skill for review
to `babysit` in the same adoption as the skills. Keeping the argument,
provider separation and [posted record](../../rules/comments.md#reviews)
lets the serving host keep reading existing drafts, hand-backs and stops.
A fourth run kind would put the owner's optional council in the factory.
See [migration](../development/adoption-compatibility.md#pull-request-delivery-migration).
