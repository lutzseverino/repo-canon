# Prove documentation scope coverage only in runs

In Repo Standards 13, prove coverage during adoption and updates.
Only an explicit `invocation: "check"` skips proof of scope membership.
Keep checking document structure and navigation.

The confirmed scope is a frozen list of files. A PR adding a document
cannot amend that list. Requiring coverage between runs would make the
PR fail until a separate adoption incorporated a file that had yet to
merge. Review the new document's links and index in its PR and bring it
into scope at the next update.
