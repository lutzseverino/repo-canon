# Install with the small Repo Standards

The owner chose this on 2026-12-31. Repo Standards 13 guided each adoption
through questions, assessments and recorded runs. Repo Canon mostly installs
plain files, so the new Repo Standards copies them, keeps one lock file and
leaves review and undo to Git.

- `standards.json` lists the files of each profile.
- The rules are installed beside a `repository-standards` skill that says which
  rules cover a file. Nothing looks them up with a command.
- `operations/repo-canon.mjs` runs the documentation check and the GitHub setup,
  which Repo Standards ran before. The README and stack checks aren't carried
  over, because they had only caught presentation.
- Repositories whose checks run outside GitHub Actions stay on Repo Standards 13,
  because the runner's identity is in its records.
- GitHub's language statistics skip Repo Canon's code through its own
  `.gitattributes` files, from `attributes/`. The project's root file is only
  the project's.
- `standards.yaml` stays while a factory serves repositories, because the
  factory and the issue validator read `.repo-standards/`.

What an adoption used to ask of a project's own files is now in the release
notes and the skill. Nothing records that an agent considered each rule.
