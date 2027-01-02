# Changelog

The notes of 0.37.0 and earlier are on [GitHub Releases](https://github.com/lutzseverino/repo-canon/releases).

## 0.40.1

Dependabot's pull requests pass the description check.

### What to do

Nothing beyond the update. From a clean checkout, run this, look through the changes and commit them.

```sh
curl -fsSL https://repo-standards.com/repo-standards.mjs | node - update https://github.com/lutzseverino/repo-canon --version v0.40.1
```

**Repositories a factory serves, or whose checks run outside GitHub Actions:** stay on Repo Standards 13 and update with `adopt` as before.

### Fixed

- **Dependabot's pull requests no longer fail `PR metadata`** because its descriptions lack your template's sections. Their titles are still checked. For one that is already open, comment `@dependabot rebase` after the update. ([#1593](https://github.com/lutzseverino/repo-canon/pull/1593))
- **A conversation that hands out work with Scriptorium looks busy until that work is done,** in apps that show background commands. Before, it could look finished while its workers were still running. ([#1594](https://github.com/lutzseverino/repo-canon/pull/1594))

## 0.40.0

Agents find the cause and the solution themselves instead of receiving them from whoever passes your request on, and they try the result before they call it done.

### What to do

Nothing beyond the update. From a clean checkout, run this, look through the changes and commit them.

```sh
curl -fsSL https://repo-standards.com/repo-standards.mjs | node - update https://github.com/lutzseverino/repo-canon --version v0.40.0
```

**Repositories a factory serves, or whose checks run outside GitHub Actions:** stay on Repo Standards 13 and update with `adopt` as before.

### Changed

- **Your words reach the agent that does the work.** It gets your request, why you want it, your decisions and limits, what was observed, and how the result will be used. The cause and the solution are its own to find. ([#1590](https://github.com/lutzseverino/repo-canon/pull/1590))
- **A request that changes several repositories** goes to one agent per repository, which finds out what the rules there require and also makes the change. It no longer waits for separate advice first. ([#1584](https://github.com/lutzseverino/repo-canon/pull/1584))
- **Agents try each main thing you'll use the result for, once,** before they reply, and claim only what a check showed. ([#1588](https://github.com/lutzseverino/repo-canon/pull/1588))
- **Before an agent deletes data of yours that can't be restored,** another agent compares its contents with what stays. Matching names and sizes are not enough. ([#1587](https://github.com/lutzseverino/repo-canon/pull/1587))
- **A studio round is reviewed as soon as you can use its version.** Open work, unanswered questions and new requests no longer hold the review back. ([#1589](https://github.com/lutzseverino/repo-canon/pull/1589))

### Fixed

- `babysit` keeps waiting through short GitHub outages instead of stopping. A lasting outage during the merge still comes back to you. ([#1591](https://github.com/lutzseverino/repo-canon/pull/1591))

## 0.39.0

Agents now behave the same way every time: what you can count or name decides who does the work and when they ask you. Every project can also release the same way, with one yes from you.

This follows 0.37.0. There is a `v0.38.0` tag, but it was never published. Everything in it is here.

### What to do

**Most repositories:** run this from a clean checkout, look through the changes and commit them.

```sh
curl -fsSL https://repo-standards.com/repo-standards.mjs | node - update https://github.com/lutzseverino/repo-canon --version v0.39.0
```

**Repositories a factory serves, or whose checks run outside GitHub Actions:** stay on Repo Standards 13 and update with `adopt` as before.

### Breaking changes

- **The `council` skill is now `studio`.** The steps are the same. The update removes `council` and installs `studio`. Use the new name in your prompts and instructions. If you installed skills separately, remove the old folder and its link yourself. ([#1578](https://github.com/lutzseverino/repo-canon/pull/1578))
- **The `release` skill has one procedure for every project.** It no longer uses a release planning issue, holds on pull requests or a pinned commit. A release is now one pull request with the version and its notes in `CHANGELOG.md`, one yes from the owner, and a `v1.2.3` tag whose workflow publishes everything. If your repository has no such workflow, the skill sets one up first. ([#1579](https://github.com/lutzseverino/repo-canon/pull/1579))

### Changed

- **A method that needs you starts only when you name it:** a grill, a studio, or choosing between prototypes yourself. For everything else, agents fill the gaps in your request and tell you the choices that matter in their first message. They still ask about releases, money, legal terms, access and anything that can't be undone. ([#1576](https://github.com/lutzseverino/repo-canon/pull/1576))
- **The front door decides by what can be counted.** The conversation changes one file you named, with its test. Everything else goes to another agent before the conversation studies the code, so it stays free to answer you. Research on the web goes to another agent too, and a new site, screen, game or app starts with prototypes. ([#1580](https://github.com/lutzseverino/repo-canon/pull/1580), [#1582](https://github.com/lutzseverino/repo-canon/pull/1582))
- **A request that changes several repositories** first gets advice from one fresh agent per repository, before anything is built. ([#1581](https://github.com/lutzseverino/repo-canon/pull/1581))
- **A grill ends with one real example** that runs through the whole design, including what happens when it fails. ([#1582](https://github.com/lutzseverino/repo-canon/pull/1582))

### Fixed

- `node operations/repo-canon.mjs setup` finishes the first time. GitHub can return the old merge settings for a few seconds after a change, and 0.37.0 took that for a failure. If it only told you that the squash merge settings didn't match, they were applied. ([#1577](https://github.com/lutzseverino/repo-canon/pull/1577))
