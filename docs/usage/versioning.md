# Release versioning

Repo Canon uses [Semantic Versioning 2.0.0](https://semver.org/), following the
release convention of the Repository Standards product. The
[versioning decision](../adr/0003-follow-product-release-versioning.md) records
why this scheme was selected. Repo Canon versions identify the standards source;
the supported CLI version is a separate compatibility requirement recorded in
the [source profile](../development/source-profile.md).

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

`standards.yaml` declares `requires.repo-standards` as an open-ended minimum,
currently `>=13.0.0`. It names the oldest public Repository Standards CLI this
source was validated against, public CLI 13.0.0. The
[source profile](../development/source-profile.md) records that validation, and
the [requirement decision](../adr/0005-require-an-open-ended-minimum-cli-version.md)
records why the form was chosen. Repository Standards evaluates that
requirement only when an adopter selects a standards version, and never
re-validates it afterwards, so a CLI update from retained inputs, without
source flags, succeeds even when the retained range excludes the new CLI. An
exact or upper-bounded requirement would instead stop a newer CLI outside the
range from selecting the next standards version. The trade-off of
an open-ended minimum is that an adopter can run a CLI this source was never
tested against; the `repo-standards/v2` format version carries that
compatibility promise instead.

Raising the minimum is a compatible change, not a breaking standards change. It
leaves every adopting repository conforming, its workflow unchanged, and its
files untouched, which is the test above; an adopter that does not update its
CLI keeps the standards version it already selected. On its own, the change is
committed as a `chore` and published as a patch release; a release that also
carries breaking changes is versioned for those. Release notes still name the
new minimum and why it moved.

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
