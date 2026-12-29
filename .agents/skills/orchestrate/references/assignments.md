# Assignment format

`scriptorium submit` reads one JSON object on stdin:

```json
{
  "version": 1,
  "key": "receipts-export-1",
  "operation": "implement",
  "title": "Export receipts",
  "brief": "Add exportReceipts(receipts, date) in src/receipts.js. Return CSV with the header reference,delivered_at, sorted by reference, for receipts delivered on that UTC date. With no matches, return only the header. Add tests for both cases; npm test must pass. Add no command or storage.",
  "branch": "export-receipts"
}
```

| Field        | Use                                                                                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`        | Your name for the request in that repository. After a lost response, resend the same key and content to get the same assignment.                                           |
| `operation`  | `implement` returns a tested change on `branch`; it needs a clean checkout and a check command. `run` returns an answer and writes nothing. `outcome` is a combined result. |
| `title`      | A short name for the task, shown in status.                                                                                                                                |
| `branch`     | `implement` only: a new local branch.                                                                                                                                      |
| `base`       | `implement` only. A committed revision or an assignment such as `A2`. Defaults to `HEAD`.                                                                                  |
| `root`       | The root assignment this one contributes to. Omit it for the root itself.                                                                                                  |
| `dependsOn`  | Assignments that must complete first.                                                                                                                                      |
| `references` | Sources to pass to the worker.                                                                                                                                             |
| `priority`   | `high`, `normal` or `low`. Add `--urgent` to the command when the owner wants it ahead of ordinary work.                                                                   |
| `group`      | A label that `scriptorium hold` and `scriptorium release` accept, for pausing related work together.                                                                                         |
| `check`      | `implement` only. Defaults to `npm test` when defined.                                                                                                                     |

The worker has no network and uses the packages installed in the checkout, so
install the repository's dependencies there before submitting.

`scriptorium` does not offer independent review yet; if the
owner asks for one, tell them so.
