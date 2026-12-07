# Trust the runner account a repository variable names

Status: accepted (2026-11-20); amends
[ADR 0034](0034-choose-where-checks-run-at-adoption.md): readiness at
`self-reported` stays with the owner.

## Account location amendment

[#1253](https://github.com/lutzseverino/repo-canon/issues/1253) moves the
trusted runner login to `accounts.runner` in the repository selection.
Repository Standards 13.0.0 introduced `adopt --account role=login` and the
`accounts` map. Canon's remote readers use the destination's selection at
the same pinned default-branch commit as its other trusted configuration.
The repository owns the login, and Repository Standards owns the selection.

At `runner`, the declared account must post the issue-contract verdict and
the required check statuses. An absent, malformed or unreadable declaration
refuses runner trust. At `github`, readers trust `github-actions[bot]`.
The validator identifies its own results by its acting login. The adopter
sets the factory's trusted contract-result author separately. At
`self-reported`, the owner applies readiness and merge requires
`PR metadata` and `Review rerun` for the exact head.

The same selection names `accounts.factory` for the validator's separate
readiness authority. Canon owns the run line and attestation format under
[ADR 0047](0047-read-nothing-scriptorium-owns.md). See
[Declare trusted accounts](../usage/adopt-repo-canon.md#declare-trusted-accounts)
for the migration.

## Original decision

The owner answered "yes to all" on #908 on 2026-11-19. That answer made the
runner's account the trusted author at `runner` and left readiness with the
owner at `self-reported`, knowingly narrowing ADR 0034's "Readiness ... must
each work at every check location". On 2026-11-20 the owner answered on #908
"I'll follow your rec for rc908.", choosing a repository variable because it
"adds no new file shape and keeps 'keeps no runner registry'". Any credential
holding "Variables: read" reads the variable through the API, while the
retired `REPO_CANON_RUNS_ON` was read only by workflows.

The Actions token cannot read repository variables through the API. On
2026-11-20 the owner therefore answered the triage grill on #1226 by accepting
the recommendation: "On all the other stuff, I'll follow your recommendation."
The validator trusts its acting login and never reads the variable. Only the
readiness command and merge read it. When either cannot, it trusts no account
beyond `github-actions[bot]`: "This can only refuse, never admit." No installed
workflow changes.

## Considered options

- A Repo Canon-owned file naming the account: rejected, because it adds a new
  public file shape and a runner registry.
- Reading the factory's configured result author: rejected, because Repo Canon
  reads nothing Scriptorium owns
  ([ADR 0047](0047-read-nothing-scriptorium-owns.md)).
- Any account holding a readiness role: rejected, because an agent on such an
  account could post its own approval.
- Self-reported contract results under the worker's account: rejected, because
  the author and the reviewer can share one account.
- Passing the variable to the validator from the issue-contract workflow:
  rejected, because every adopter's installed workflow would change.
- Giving the issue-contract workflow a credential that can read the variable:
  rejected, because every adopter at `github` would need a new secret or App.

## Consequences

- A runner must publish fresh results under the declared account after a
  change of identity. Earlier results from another account cannot satisfy
  the runner's required checks.
- Readers need access to the destination's trusted configuration. The
  change removes the repository variable API read and its permission
  requirement.
