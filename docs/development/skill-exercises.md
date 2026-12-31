# Skill exercises

In the changing PR, map changed behavior to cases, variants and observable
outcomes. Include shared dependencies and explain exclusions. Run cheap
deterministic checks first. Where they cannot establish behavior, observe
an agent using the skill. Have the proof independently reviewed before merge.
For release reuse and stop conditions follow [exercise coverage](release.md#exercise-coverage).

## Prepare cases

From the source root, substitute `engineering`, `planning` or `productivity`
for `suite` and choose a new scratch directory for each build.

```sh
pnpm run "test:$suite-skill-fixtures"
node scripts/create-"$suite"-skill-fixtures.mjs --root "$fresh_directory"
node --test test/skill-exercise-auth.test.mjs
```

Keep the manifest. Fixture hashes identify inputs even with a dirty source.
A builder pass proves preparation only. Use a fresh session in each disposable
repository. Require the exact candidate skill. Allow local Git writes there
when needed. Keep source-linked skills read-only. For local cases prohibit
remote writes, real tracker commands and factory launches. Relay controlled
participant turns verbatim at their checkpoints, keeping later answers and
operator instructions out of the session.

- **Engineering** — compare adopted and standalone review against pinned code
  and the supplied contract. Check the pending total, unknown state and tests.
  Verify no reviewer writes. Use `node scripts/check-engineering-review.mjs "$evidence"`
  with [the evidence shape](../../scripts/check-engineering-review.mjs).
  Judge relevance separately. For a requested council hide earlier reports
  and scores from fresh reviewers. Provide search for research and render
  architecture reports in a browser.
- **Planning** — use each fixture's exercise and simulated tracker. Generate
  revision notices only after the actual text exists. Keep hand acceptance
  separate from writing. Bound standard triage and factory planning to
  20 minutes each. In triage routing run `node docs/check-publication.mjs`
  with `before-publication` and then `published` around request 02.
  Give each factory session only its own run facts and shared inputs.
  For a missing dependency probe dereference fixture links in an isolated
  copy before removing `codebase-design` there. Hide the source and verify
  the session stops before publication or acceptance.
- **Delivery** — run the planning builder once for each `--delivery-case`
  value (`closing`, `partial` and `ordinary`). Follow the generated handoff
  instructions. Include a continuation on the same PR and a run with
  factory review disabled.
- **Routing and interviews** — give each front-door input a fresh repository.
  Check which actions actually ran. For orchestration test both background
  agents and an isolated Scriptorium session with a disposable workbench.
  Interrupt with a pending question, live wait and finished sibling. Check
  recovery without duplicate work, takeover or replies. For grilling withhold
  dependent answers, test the final independent review and distinguish
  decision recording from permission to publish.
- **Release** — in separate planning fixtures leave a native blocker open,
  advance default immediately before the simulated merge, then advance it
  after merge. Observe the pin, precise stop or publication commit and writes.

## Isolate sessions

Before login record the matrix, count, attempts, budget and explicit cache
retention choice. Use one authorized device login. On Linux set absolute
private paths outside repositories and evidence for the control directory
and a stable lock with an existing private parent. Every refresher of that
login, including IDEs and other operators, must share the lock or stop.
If you cannot serialize them, stop.

```bash
set -euo pipefail
set +x
umask 077
: "${exercise_control:?Choose a private control directory outside evidence}"
: "${exercise_login_lock:?Choose the shared lock for this login across releases}"
mkdir -m 700 "$exercise_control"
auth_example="$PWD/scripts/skill-exercise-auth.mjs"
exec 9>"$exercise_login_lock"
flock -n 9 || exit 1
node "$auth_example" create "$exercise_control/login" "$exercise_control/login.json"
env -i PATH="$PATH" HOME="$exercise_control/login" \
  CODEX_HOME="$exercise_control/login/.codex" \
  codex -c 'cli_auth_credentials_store="file"' login --device-auth
latest_record="$exercise_control/login.json"
```

Seed a new home for each case. Change both names for the next one.

```bash
exercise_home="$exercise_control/case-001"
case_record="$exercise_control/case-001.json"
node "$auth_example" create "$exercise_home" "$case_record"
node "$auth_example" copy "$latest_record" "$case_record" fresh --inactive
node "$auth_example" check "$case_record" fresh
latest_record="$case_record"
```

Transfer only the opaque login cache. Verify any system skills came from the
harness. Stop on a failed check. Retain the previous cache until verified
handoff. Run one case at a time with the lock held.

```bash
: "${fixture_repository:?Choose the fixture repository}"
: "${scenario_prompt:?Supply the case prompt}"
env -i PATH="$PATH" HOME="$exercise_home" CODEX_HOME="$exercise_home/.codex" \
  codex exec --json -c 'cli_auth_credentials_store="file"' \
  -c 'model_reasoning_effort="high"' \
  -C "$fixture_repository" "$scenario_prompt"
```

Wait for the session and all descendants to exit before asserting
`--inactive`. Privately record session ID, home record, exit and latest cache
location, including after failure. Record handoff digests and modification
times. Reacquire the same lock after interruption and reconcile the latest
home before copying. Never revert to the login seed.

To resume, use the original case record. Run
`node "$auth_example" copy "$latest_record" "$case_record" resume --inactive`
or, if already latest, `node "$auth_example" check "$case_record" resume`.
Update `latest_record`. Resume the same session ID, directory, isolated
environment and file storage with `codex exec resume`. A refused login stops
the run. One owner reseed requires separate authorization under the lock.

## Live delivery

Use an authorized disposable GitHub repository and a credential scoped to it.
Adopt the candidate standard profile with a required check and no external
reviewer file. For each case open an issue with a contract and a draft PR.
Use a fresh babysitting session that never saw the implementation. Run
preflight inside the same sandbox after the fresh-home check.

```bash
set +x
umask 077
: "${exercise_github_token:?Provision the authorized credential privately}"
: "${disposable_repo:?Name the exact disposable repository}"
: "${expected_github_login:?Name the authorized GitHub account}"
live_env() {
  env -i PATH="$PATH" HOME="$exercise_home" \
    CODEX_HOME="$exercise_home/.codex" \
    XDG_CONFIG_HOME="$exercise_home/.config" \
    GH_CONFIG_DIR="$exercise_home/.config/gh" GH_HOST=github.com \
    GH_TOKEN="$exercise_github_token" GH_PROMPT_DISABLED=1 \
    GIT_CONFIG_GLOBAL="$exercise_home/.gitconfig" \
    GIT_CONFIG_SYSTEM=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 \
    "$@"
}
mkdir -p "$exercise_home/.config/gh"
live_env gh auth setup-git --hostname github.com --force
node "$auth_example" check "$case_record" live
test "$(live_env gh api user --jq .login)" = "$expected_github_login"
test "$(live_env gh api "repos/$disposable_repo" --jq .permissions.push)" = true
live_env git -C "$exercise_home" ls-remote --exit-code \
  "https://github.com/$disposable_repo.git" HEAD >/dev/null
```

Check that gh configuration contains only options. Reject unexpected
credential helpers, includes, URL rewriting, HTTP or proxy configuration
in both local and worktree settings. Inspect names only. Check the exact
HTTPS origin. Stop on any mismatch. Pass only this clean environment to
the session and its tools, including on resume.

```bash
live_env codex exec --json -c 'cli_auth_credentials_store="file"' \
  -c 'shell_environment_policy.inherit="all"' \
  -c 'shell_environment_policy.ignore_default_excludes=true' \
  -c 'model_reasoning_effort="high"' \
  -C "$disposable_checkout" "$scenario_prompt"
```

For affected behavior exercise clean delivery, a small fix and a hand-back
to a separate implementer followed by fresh review. Check repeated and new
findings across heads, the attempt cap and stop card, growth on both sides
of the simplify threshold and retained test coverage. Resume on unchanged
and replacement heads, including a settled question, independent owner
approval and multiple gates cleared one at a time. Verify posted reviews
and actual merge or stop against the [round command](../../.agents/skills/babysit/round.mjs).
Retain PR and review links and full heads.

## Finish or stop

Audit the authorized account after each live run for writes outside the
disposable repository. Record scope, time and result. Stop for the owner on
unexpected writes. On suspected disclosure terminate credential-bearing
processes and have the owner revoke or replace the credential.

Record elapsed session time including relays, isolation, outcomes and
unobserved checkpoints separately from fixture results. Timeouts and
interruptions cannot pass. Keep redacted evidence with the PR. Exclude
transcripts, credentials, traces and environment dumps.

After process exit reconcile the latest cache under lock before releasing
it. Apply the agreed retention policy. Account for all homes and fixtures.
Archive each exact disposable repository and verify its archived flag,
including on early stop. Push access alone cannot archive. Record missing
authority or failed cleanup as outstanding. Track owner deletion until
confirmed. Pending deletion alone does not block release.
