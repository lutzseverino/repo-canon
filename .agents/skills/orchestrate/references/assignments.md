# Assignment format

`scriptorium submit` reads one JSON object on stdin:

```json
{
  "version": 1,
  "key": "receipts-export-1",
  "operation": "implement_and_review",
  "title": "Export receipts",
  "brief": "Add exportReceipts(receipts, date) in src/receipts.js. Return CSV with the header reference,delivered_at, sorted by reference, for receipts delivered on that UTC date. With no matches, return only the header. Add tests for both cases; npm test must pass. Add no command or storage.",
  "branch": "export-receipts"
}
```

| Field        | Use                                                                                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`        | Your name for the request in that repository. After a lost response, resend the same key and content to get the same assignment.                                           |
| `operation` | `implement_and_review` returns a tested change on `branch` and a separate worker's verdict on it. `review` returns a verdict on existing commits. `implement` returns the tested change with no review. `run` returns an answer and writes nothing. `outcome` is a combined result. |
| `title`      | A short name for the task, shown in status.                                                                                                                                |
| `branch` | A new local branch for `implement` or `implement_and_review`, which also need a clean checkout and a check command. |
| `base` | A committed revision, or for an implementation an assignment such as `A2`. Implementations default to `HEAD`. `review` requires it. |
| `head` | `review` only: the committed revision to judge. |
| `intent` | What else the owner said about the result, for the worker and the reviewer. |
| `root`       | The root assignment this one contributes to. Omit it for the root itself.                                                                                                  |
| `dependsOn`  | Assignments that must complete first.                                                                                                                                      |
| `references` | Sources to pass to the worker.                                                                                                                                             |
| `priority`   | `high`, `normal` or `low`. Add `--urgent` to the command when the owner wants it ahead of ordinary work.                                                                   |
| `group`      | A label that `scriptorium hold` and `scriptorium release` accept, for pausing related work together.                                                                                         |
| `check` | Implementations default to `npm test` when defined. A `review` runs one only when given. |

The worker and `check` have no network and use the packages installed in the
checkout given to `--local`, so install the repository's dependencies there
before submitting. Other requests share the main checkout. For a change that
needs different packages, install them in your own copy of the repository and
submit from that copy.
`check` can write only in its own copy of the repository and `/tmp`.

When a request is split, each review sees only its own part. Give the last part
the whole request's acceptance list and ask for a check of the parts together
against it. This needs no extra review.

A rejection returns the tested branch, verdict and findings to you. Nothing
retries it automatically. `scriptorium resume <A> --text` corrects it on the
same branch and gets a new review. When a review ends without a verdict it is still owed:
`scriptorium resume <A>` asks for it again.
