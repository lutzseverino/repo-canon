# Writing while waiting

Generate a fresh token with `node -p "require('node:crypto').randomUUID()"` for
each armed wait. Pass that value as `WORKBENCH_WAIT_TOKEN` to the background
[`wait`](launches.md#the-workbench-script) and to your own foreground `write`
and `brief` commands. Keep it in the owning session.

Send the complete updated inbox, index, plan or launch brief on standard input.

```sh
WORKBENCH_WAIT_TOKEN="$wait_token" node <skill>/workbench.mjs write <workbench> <record-relative-path> < <updated-record>
```

Use the usual `brief` command with the same token when starting a launch.
Append to plan logs as usual, including report receipts. Workers write reports
without the token. The wait reloads attributed writes and remains armed for
incoming messages, finished unconsumed reports, observed upstream commits
and other writers' edits.
