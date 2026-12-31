# Standards source

Check both [standards.json](../../standards.json) and
[standards.yaml](../../standards.yaml) when a shared file changes.
The [installer decision](../adr/0063-install-with-the-small-repo-standards.md)
explains which profiles each manifest serves.

## Change a declaration

- Keep shared values in exact files. Leave project choices to the repository.
  A new YAML default reaches the workbench unless explicitly excluded.
  Keep the workbench's own agent instructions. Check profile differences and
  Claude links with `node --test test/standards-json.test.mjs`.
- Ship the full runtime. Installed JavaScript runs directly under Node,
  including in CommonJS repositories. Use JSDoc for types. Check imports
  both from installed paths and from the smaller set of resources retained
  for each YAML operation. Include transitive helpers, parser bundles and
  their notices. A source checkout can hide a missing resource.
- When adding or moving installed scripts, check
  [Git attributes](../../guidance/git-attributes.md) against
  [the release fixture](../../scripts/release/adoption-fixture.mjs)
  and the [small installer attributes](../../attributes). Downstream code
  statistics should exclude Canon's scripts while Canon counts its own.
- Keep declaration keys plain and defaults and profiles in block mappings.
  The [documentation drafter](../../discovery/draft-documentation-scope.mjs)
  reads its retained manifest because discovery receives no list of other
  owners. Use single-line scalars for `kind`, `target`, `name` and `exclude`,
  without escapes, tags, anchors or aliases. A YAML parser accepting the
  manifest does not prove discovery can read it.
- Test discovery and checks together on the same fixtures. Include a maintained
  root alongside workspace members and a shared-only root. An unreadable
  workspace can change membership even when the packages list looks valid.
  Keep stack proposals disjoint. Test the case where no Project matches.
  Expect `noScope: true` in that case. An empty scope would apply the
  stack's rules to the whole repository.
  For docs, check missing indexes and arbitrary Project locations with the
  confirmed scope. See [coverage between runs](../adr/0022-prove-documentation-scope-coverage-only-in-runs.md).
  Report ordinary-language collisions in the newcomer glossary check as
  findings. Do not silently relax the match.

## Validate the source

Export `REPO_STANDARDS_PREFIX` as the absolute installation directory of
the public CLI at the [required minimum](../usage/versioning.md#the-required-cli-version).
Without it, the [adoption fixtures](../../test/helpers/fixture-source.mjs)
try to download the CLI from npm even for local tests.

If you need to install it, set `scratch` to an absolute directory outside
the checkout and run these commands with registry access.

```sh
export REPO_STANDARDS_PREFIX="$scratch/cli"
npm install --prefix "$REPO_STANDARDS_PREFIX" --ignore-scripts \
  --registry=https://registry.npmjs.org @lutzseverino/repo-standards@13.0.0
```

Validate from the same shell as the tests.

```sh
"$REPO_STANDARDS_PREFIX/node_modules/.bin/repo-standards" source validate "$PWD" --json
```

Require `valid: true`, no errors and all three YAML profiles. This checks
declarations without executing operations or proving adopter coverage.
Run the applicable suites before relying on an installation.

```sh
node --test test/repository-wide-*.test.mjs
node --test test/validator-layout-*.test.mjs
node --test test/check-location*.test.mjs
node --test test/workbench-profile.test.mjs
```

The fixtures use local transports but still need registry access for runtime
installation and GitHub for historical releases.

## Self-adoption

Repo Canon uses its sources directly. Edit the skills, rules and scripts here
and open an ordinary pull request. Installing a release here could overwrite
newer work, and its file hashes would go stale as the sources change.
The repository-standards skill links to [the rules](../../rules/SKILL.md).

Run the [pre-review checks](README.md#setup-and-validation) and
`node --test test/repository-conformance.test.mjs`. With no installation
record, `node operations/repo-canon.mjs check` checks every document in scope.
[GitHub setup](github-pr-integration-setup.md) also works without a record.

Scriptorium picks up labelled issues here. Keep the two
[workflow templates](../../workflows) outside GitHub's active workflows.
Repo Standards 13 still installs them through `standards.yaml`. Validate
all three profiles and test updates in the [adoption fixtures](#validate-the-source).
