<div align="center">
  <h1>Repo Canon</h1>
  <p>A ready-made setup to install with Repo Standards: AGENTS.md, agent skills, contribution guidelines, issue and PR templates, and checks.</p>
  <p>
    <img src="https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black" alt="JavaScript">
    <img src="https://img.shields.io/badge/Node.js-24%20%7C%2026-5FA04E?logo=node.js&logoColor=white" alt="Node.js 24 or 26">
  </p>
</div>

Repo Canon puts contribution and agent instructions, skills, templates and
validation workflows into a repository and keeps them up to date. A profile is
the set of files it installs. Rules are what your own files, such as the README,
should satisfy.

## Installation

You need Git and Node.js 24 or 26. From a clean, committed working tree of your
repository, run:

```sh
curl -fsSL https://repo-standards.com/repo-standards.mjs | node - update https://github.com/lutzseverino/repo-canon
```

[Repo Standards](https://github.com/lutzseverino/repo-standards) is the tool
that installs it. It leaves everything uncommitted for you to review with Git.

For only the workflow skills, add `--profile workbench`. Commit it, and you're
done. For the rest:

1. Ask your agent:

   ```text
   Bring this repository's README, LICENSE and docs in line with the repository-standards skill, move its own agent instructions to docs/agents/project.md, list its required checks in .github/required-checks.json, and run `node operations/repo-canon.mjs check`.
   ```

2. Commit it and get it onto the default branch.
3. On GitHub, run `node operations/repo-canon.mjs setup`, which needs the
   GitHub CLI. It creates the labels, sets squash-only merging and requires the
   `PR metadata` check.

## Features

- Install contribution guidance, agent configuration, and issue and PR templates.
- Validate issue contracts (a change's agreed scope and acceptance criteria) and pull request metadata in GitHub workflows.
- Ship the workflow skills as Repo Canon's own into `.agents/skills/`, sixteen of them taken from [Matt Pocock's skills](https://github.com/mattpocock/skills), those the shared workflow relies on, each crediting the upstream release it was reconciled with and saying whether and how it differs.
- Ship a `triage` skill, taken from his and reworked, that routes each filed request by where its uncertainty lies: an independent review of its researched issue contract, or the owner's answers before one is written.
- Get independent advice on design and correctness with `review`.
- Request repeated scored assessments with `council` until the work meets your target.
- Take draft or ready pull requests through fixes, checks and merge with `babysit`.
- Ship a `release` skill that runs a release from its planning issue by the repository's own release procedure, holding while a blocker is open and stopping if the default branch moves before its release pull request merges or, without one, before publication.
- Ask for work in plain language: the `front-door` skill chooses the method, and `orchestrate` runs larger requests in the conversation or through [Scriptorium](https://github.com/lutzseverino/scriptorium).
- Offer a `factory` profile that adds factory labels, configuration and the toolchain image a host-installed factory, an unattended ticket-running service, needs to serve the repository.
- Offer a `workbench` profile that installs only the workflow skills into the owner's private workbench, with no rules, CI or branch requirements.
- Set up triage labels, squash-only merging, and a required `PR metadata` check where GitHub's plan offers one.
- Check the documentation for broken links and missing indexes.
- Offer optional Node.js, Astro and Vite tool conventions for matching code, leaving existing differing code for separate migrations.
- Install rules for the documentation tree, the repository and component introductions, the license, and the GitHub configuration.

## Usage

For a new repository, [Create a repository](docs/usage/create-repository.md)
shows how to install the creation skill, settle the basics, install Repo Canon
and continue with your idea.

To update, read the
[release notes](https://github.com/lutzseverino/repo-canon/releases) and run:

```sh
curl -fsSL https://repo-standards.com/repo-standards.mjs | node - update
```

Changes you made to installed files stay. Where Repo Canon changed the same
lines, you get ordinary conflict markers. The same command moves a repository
over from Repo Standards 13 or older.

Stay on [Repo Standards 13](docs/usage/adopt-repo-canon.md) for now if a factory
serves the repository, or if its checks run outside GitHub Actions. Both read
its records. In a factory's repository the command stops without changing
anything.

Repo Canon makes no stability promise and releases frequently. The
[versioning guide](docs/usage/versioning.md) explains compatibility and
release notes.

## Documentation

[Documentation](docs/README.md)

## Contributing

[Contribution guidelines](CONTRIBUTING.md)

## License

[MIT License](LICENSE)
