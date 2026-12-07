# Writing while waiting

Before launching each background [`wait`](launches.md#the-workbench-script),
run `node <skill>/workbench.mjs wait-token <workbench>`. Pass its output as
`WORKBENCH_WAIT_TOKEN` to the wait and keep the token in the owning session.
Arm the wait before invoking foreground `write` or `brief` with that token.
A wait arms once its first poll finds nothing to report. If a command refuses
while its wait still runs, retry with the same token; after that wait ends,
arm a new wait and retry with its token.

Send the complete updated inbox, index, plan or launch brief on standard input.

```sh
WORKBENCH_WAIT_TOKEN="$wait_token" node <skill>/workbench.mjs write <workbench> <record-relative-path> < <updated-record>
```

Generate a launch brief from its context.

```sh
WORKBENCH_WAIT_TOKEN="$wait_token" node <skill>/workbench.mjs brief <stage> <target> --plan <plan directory> --row <row> --model <model>@<effort> --reason <one line> --stages <installed factory-workflow rules> < <context>
```

Use [`append-log`](templates.md#planmd-and-logmd)
for plan logs and receipts. Log appends and worker reports need no token. The wait
reloads logs and attributed writes and stays armed for incoming messages,
unconsumed finished reports, upstream commits and other writers' edits.
