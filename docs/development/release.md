# Release procedure

Follow the [release skill](../../.agents/skills/release/SKILL.md). This page
holds only what is particular to Repo Canon.

The version is in [package.json](../../package.json). Nothing goes to a package
registry. The [release workflow](../../.github/workflows/release.yml) runs the
tests, updates the previous release to the new tag with both installers, then
creates the GitHub release.

**Pushing the tag already publishes.** The small Repo Standards installs from
Git tags, so `update` offers the new version before the workflow finishes. Tag
only a merge commit whose pull request passed `Test`. Repo Standards 13 offers
the version once the GitHub release exists.

## In the release pull request

Set `adopter-action` in [standards.yaml](../../standards.yaml) to one plain line
saying what repositories on Repo Standards 13 must do beyond adopting, or remove
it if there is nothing. In the notes, say which profiles a breaking change
affects and what users of the small Repo Standards must do in their own files.
[Release versioning](../usage/versioning.md) says what counts as breaking.

## Check the result

In an empty Git repository, run the [installation command](../../README.md#installation).
Its first line must name the new version.

## The update checks

The workflow runs these against the pushed tag. They need registry and GitHub
access and a signed-in `gh`. Repeat them locally with the release tags fetched
and the installer saved from its [published address](../../README.md#installation).

```sh
node scripts/release/check-installer-update.mjs "$installer" "$tag" "$tag"
GH_TOKEN="$(gh auth token)" node scripts/release/check-update.mjs "$tag" "$tag"
```

The second covers the version 13 `adopt` path. Remove it with its
[fixture](../../scripts/release/adoption-fixture.mjs) once no factory repository
needs it, keeping what the test suite still imports.
