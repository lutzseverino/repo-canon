# Factory workflow adoption guidance

Confirm an empty scope for `factory-workflow`. Assess it as `satisfied` once the
host, configuration and label roles below fit the repository, or `blocked` with
the conflict that prevents it.

## Host compatibility

Before merging, upgrade the host to Scriptorium v5.0.0 or a compatible later
release. After merging, verify that it accepts the configuration, reads v5
verdicts, resumes pickups and uses the `state:carried` role.

`.scriptorium/config.json` maps each run kind to its skill and names every label
by role. `contractResult.author` is `github-actions[bot]` at `github`. At
`runner`, set it to the login declared as `accounts.runner`. At `self-reported`,
the owner applies readiness.

Declare `accounts.factory` to let that account grant readiness. See
[Declare trusted accounts](../docs/usage/adopt-repo-canon.md#declare-trusted-accounts).

A configuration only at the legacy `.factory/config.json` supplies no holds.
Before merging, follow the [toolchain image guidance](factory-sandbox-image.md)'s
check for legacy hold labels.

Remove launch instructions that promise a stand-in model for a narrower label.
See the [Scriptorium migration guidance](https://github.com/lutzseverino/scriptorium/blob/scriptorium-v5.0.0/docs/usage/host.md#migrating-from-the-original-191-selection).

## Canon label roles

The defaults are `factory:hold` for the repository hold, `factory:release-hold`
for the release hold and `model:` for model labels. A repository that uses other
names, or none, declares only those in `.github/factory-label-roles.json`, where
`false` turns a role off:

```json
{
  "version": 1,
  "repositoryHold": "ops:hold",
  "releaseHold": false,
  "modelLabelPrefix": "llm:"
}
```

Check it against the serving factory. The profile's check validates the file.

## App-author policy opt-in

Ask only when this run first selects the factory profile; read the previous
adoption record before the run changes it. Ask the repository's maintainer:
"After this adoption is delivered, do you want to install the optional app-author
review policy? If yes, which app identity does this repository name as its
author?" Explain that matching pull requests skip the outside reviewer and keep
their required checks, internal review and merge authorization. Record the answer.

On yes, add the file in a separate commit after the adoption is delivered, using
the [policy format](github-repository-configuration.md#factory-app-author-review-policy).
Never pick or copy an identity yourself. Leave an existing policy unchanged.
