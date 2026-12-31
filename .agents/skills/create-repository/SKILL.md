---
name: create-repository
description: Create a repository, adopt standards and continue with the owner's idea in the new repository.
disable-model-invocation: false
---

Check that the separately installed `adopt-repository-standards` skill is
available before creating anything. If missing, pause for installation.

## Settle the basics

Reuse supplied answers. Ask one question at a time about what remains.

1. Confirm the name and one-line purpose. Stop if the work belongs elsewhere.
2. Settle the parent directory and, for a remote, the hosting namespace and
   visibility. If hosting access is unavailable, explain the local option.
3. Confirm the license, including “none for now”, for adoption. Ask before
   accepting legal terms.

## Create

Resolve the destination. Check it and its ancestors with Git for existing
repositories, including linked worktrees and bare repositories. Use a new
empty directory outside them. Preserve existing content.

Initialize the configured default branch, asking if unknown. Commit only
`README.md` with the confirmed name and purpose. For remote hosting, use the
supplied authenticated tool to create an empty remote with the agreed
visibility. Connect it and push the founding commit.

## Adopt

For a remote GitHub project, meet the selected source's Required checks
prerequisite first. From the clean default branch invoke
`adopt-repository-standards`. Pass a source only if the owner named one.
Let the command ask its profile questions and carry the license answer into
contextual work.

Follow the printed steps and the source's Adoption delivery guidance,
including remote setup continuation. For local projects, keep the completed
adoption on its branch ready for a later pull request. Report the path,
remote if created, branches, pull requests and any deferred steps.

## Continue

In the adopted project, read `AGENTS.md` and take the owner's original idea
through `front-door` as any other request. A skills-only workbench already
has `front-door` and skips the project instructions. Keep subsequent
changes separate from adoption. Branch local work from the completed adoption.
