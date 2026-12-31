# Release versioning

Versions are `1.2.3` for breaking change, feature and fix. Below 1.0 a breaking
change raises the middle number, so read the notes before taking such an
update. There are no pre-releases.

Repo Canon makes no stability promise and releases often. You can update to
every release from the one before it, including a breaking one. The release
workflow tests that update before it publishes the
[release notes](https://github.com/lutzseverino/repo-canon/releases). A
published version never changes. Corrections come in a new one.

## What counts as breaking

A change is breaking when a repository that followed the standards must do new
work to keep following them, even if its application runs as before. A newly
required README section is one. The notes name each breaking change first and
say what to do.

## The required CLI version

This matters only on [Repo Standards 13](adopt-repo-canon.md).
`standards.yaml` sets `requires.repo-standards` to `>=13.0.0`, and Repo
Standards checks it when you select a version. It has no upper bound, because an
upgraded CLI could then keep using the inputs it has but not select the next
release. Raising the minimum alone counts as a fix, since you can stay on your
release and CLI without changing anything.
