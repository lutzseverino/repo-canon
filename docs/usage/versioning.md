# Release versioning

Repo Canon uses [Semantic Versioning 2.0.0](https://semver.org/).
The release number identifies the standards source. The
[required CLI version](#the-required-cli-version) is independent.

Repo Canon makes no stability promise and releases frequently. Every release,
including a breaking one, must be adoptable from the previous release in one
`adopt` with no hand edits. Release verification checks that path, allowing only
the contextual work named in the CLI's derived adopter-action line. Actions
outside adoption are stated separately in the release notes.

Each release is also installable with the small Repo Standards, whose files
`standards.json` lists. The rest of this page is about `standards.yaml` and
`adopt`, for repositories still on Repo Standards 13.

To stay current, run `adopt` with the newest published CLI, or opt in to the
installed [scheduled update workflow](adopt-repo-canon.md#automated-updates).
See the [adoption guide](adopt-repo-canon.md) for updating and reviewing the
resulting changes.

## Compatibility for adopters

A breaking standards change makes a previously conforming repository require
new mandatory migration work or an incompatible workflow change to remain
conforming. Adding a required README section that makes existing conforming
repositories fail is breaking, even if their applications still run normally.

Release notes identify breaking requirements and explain their migration.
Published source versions retain their original contents; corrections receive
a new version.

## The required CLI version

`standards.yaml` sets `requires.repo-standards` to `>=13.0.0`. Use the
minimum version for [source validation](../development/source-profile.md#validate-the-source).
Repo Standards checks that requirement when selecting a standards version.
Updating just the CLI from retained inputs skips the check. An upper bound
could therefore leave an upgraded CLI able to use retained inputs but
unable to select the next release. With an open minimum, compatibility
above the tested version relies on the `repo-standards/v2` format.

Raising the minimum alone is a compatible change. Adopters who keep their
CLI can stay on the selected release without changing files or workflows.

## Before 1.0

Versions beginning with `0` indicate initial development. Repo Canon uses the
following bump convention during this period:

| Change                      | Example next version |
| --------------------------- | -------------------- |
| Compatible fix              | `0.1.0` to `0.1.1`   |
| Raised required CLI version | `0.1.0` to `0.1.1`   |
| Compatible feature          | `0.1.0` to `0.2.0`   |
| Breaking standards change   | `0.1.0` to `0.2.0`   |

A middle-number bump can contain either compatible features or breaking changes;
read the release notes before selecting it for adoption.

## From 1.0

Breaking standards changes advance the major version. Compatible features
advance the minor version, and compatible fixes advance the patch version.

## Selecting an adoptable release

The supported CLI requires a published GitHub release with a version such as
`v0.1.0`, without a prerelease suffix or GitHub prerelease designation. An
ordinary `0.x` release remains an initial-development version; publication does
not establish a `1.0` compatibility promise.

`adopt` offers these releases, newest first; [Adopt Repo Canon](adopt-repo-canon.md)
covers the choices it asks about.
