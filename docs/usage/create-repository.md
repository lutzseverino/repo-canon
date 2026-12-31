# Create a repository

Try “Use create-repository to start a repository for my field notes.”
The skill creates the repository, adopts standards and continues with your
idea there. The workbench profile includes it. Outside a workbench, install
it at user scope.

## Install before starting

Run installation **outside every Git checkout**, at user scope, so the skills
are available before the new repository exists. Use macOS or Linux, stable
Node.js 24 or 26, npm and Git 2.32 or newer. Select your agent with `--agent`;
the examples use `codex`. The
[standalone installation guide](install-skills.md#install-from-a-release)
explains tagged installation, copying a complete skill directory when the
installer is unavailable, and how to update it.

Choose a [published Canon tag](https://github.com/lutzseverino/repo-canon/releases)
containing this change. Install the creation skill and Repository Standards'
separately published adoption skill.

```sh
canon_tag='<published-tag>'
npx skills@1.5.25 add "https://github.com/lutzseverino/repo-canon/tree/$canon_tag/.agents/skills" \
  --global --agent codex --copy --skill create-repository
npx skills@1.5.25 add https://github.com/lutzseverino/repo-standards/tree/v13.0.0/skills/adopt-repository-standards \
  --skill adopt-repository-standards --global --agent codex --copy
```

Canon's bundled `repository-standards` looks up rules and updates in an
already adopted repository; it cannot replace `adopt-repository-standards`.
The latter starts `adopt`, which installs its runtime pin. See the
[product's tagged installation guide](https://github.com/lutzseverino/repo-standards/blob/v13.0.0/docs/usage/guides/install.md#install-the-adoption-skill).

## Interview and founding commit

Supply the name, purpose, parent directory and license preference. For a
remote, supply authenticated hosting access, namespace and visibility.
The agent asks for missing choices and uses a new empty directory outside
existing repositories. The first commit contains only the README with the
name and purpose. For remote work the agent creates an empty remote and
pushes that commit.

## Adoption and delivery

The creation skill invokes `adopt-repository-standards` in the clean founding
repository. It passes a source only if you named one; otherwise that skill's
Repo Canon default applies. `adopt` owns the profile questions: standard for
a repository no factory serves, factory for one served by a host-installed
factory, workbench for a workbench. Creation adds no selector of its own.

Follow the CLI's guidance and pinned-runtime completion/recovery steps. Save
the pinned runtime's `status --summary` and ready-to-commit verdict **before
committing** each completed run. Deliver one run per adoption PR under the
new contribution guide, with its complete adoption record, separate review
and squash merge. Standard has no configured PR reviewer by default; its
contribution-guide review still applies without factory reviewer configuration.
A workbench commits completed adoption directly to its default branch.

After remote delivery, run `adopt` again on the clean, updated default branch
without a source, following the
[remote-setup continuation](adopt-repo-canon.md#remote-setup). Inspect its actual
selection and diff: it can propose newer CLI/standards pins, rerun discovery
and contextual assessment, and write bookkeeping even with unchanged pins.
Complete that run too, applying available remote setup or preserving its
documented deferral. Save pre-commit evidence and deliver any changed files
as another adoption PR, or a direct workbench commit. Workbench installs no
project remote setup. A second `adopt` is not a remote-settings-only guarantee.

## Continue with your idea

The agent reads the new project's `AGENTS.md` and takes your idea through
`front-door` just like a request in an existing project. Follow-up work
stays separate from adoption.

Without a supplied hosting tool/credential, or when you choose local-only,
the repository remains local. A completed adoption stays committed on its
adoption branch, with saved pre-commit evidence ready for its later PR. Follow-up
work branches from that adoption. When you want to publish the repository, follow these steps.

1. Create an empty remote with your chosen namespace and visibility, add its
   URL as a Git remote and push the founding default branch.
2. Push the adoption branch, open its adoption PR with the preserved record
   and finish contribution-guide review/merge. For a workbench, push its
   completed direct adoption commit instead.
3. On the updated default branch, run `adopt` without a source to continue
   remote setup and complete/deliver the actual run as above.
4. Push the follow-up branch and open its pull request.
