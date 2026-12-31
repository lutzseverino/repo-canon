# Recommended stacks

A stack specifies the major versions of a Project's development tools.
Projects can opt in individually or use no stack. The small installer's
standard profile supplies the [Node](../../rules/typescript-node-stack.md)
and [web](../../rules/typescript-web-stacks.md) rules for agents to consult.

With Repo Standards 13, the standard and factory profiles offer three
optional declarations, `typescript-node-stack`, `typescript-astro-stack`
and `typescript-vite-stack`. Adoption installs rules, assesses compliance
and checks manifests only for the Projects confirmed in each scope.

## CLIs and libraries

Repo Canon recommends `typescript-node` for CLIs and libraries:

| Tool or command          | Recommendation       |
| ------------------------ | -------------------- |
| Package manager          | pnpm 11              |
| Runtime                  | Node.js 24 or 26     |
| Compiler or type checker | TypeScript 7         |
| Linter and formatter     | oxlint 1, Prettier 3 |
| Test runner              | `node --test`        |
| Validation entry point   | A `validate` script  |

TypeScript 7 can compile TypeScript or type-check JavaScript through `checkJs`
when a Project's scripts need to run unbuilt.

## Sites and Apps

Repo Canon recommends `typescript-astro` for Sites, web Projects whose pages
are built ahead of time with interactive islands at most, and `typescript-vite`
for Apps, web Projects whose interface the browser renders with client-side
code that owns its routing and state. An App uses Vite with React and chooses
its own router.

| Tool or command               | `typescript-astro` (Sites)                        | `typescript-vite` (Apps)               |
| ----------------------------- | ------------------------------------------------- | -------------------------------------- |
| Framework                     | Astro 7                                           | Vite 8                                 |
| UI                            | React 19, Tailwind CSS 4, shadcn CLI 4            | React 19, Tailwind CSS 4, shadcn CLI 4 |
| Compiler or type checker      | TypeScript 6, checked by `astro check`            | TypeScript 7                           |
| Linter and formatter          | oxlint 1, Prettier 3 with `prettier-plugin-astro` | oxlint 1, Prettier 3                   |
| Test runner, when tests exist | `node --test`                                     | Vitest 5                               |
| Package manager and runtime   | pnpm 11, Node.js 24 or 26                         | pnpm 11, Node.js 24 or 26              |
| Validation entry point        | A `validate` script that runs `astro check`       | A `validate` script                    |

Neither stack uses ESLint, and neither requires tests. Sites stay on
TypeScript 6 because `@astrojs/check` accepts only TypeScript 5 or 6. Both
stacks use shadcn with a `base-*` style and lucide icons, leaving the visual
style after `base-` and the colour theme to each Project. The package
holding `components.json` owns the `ui:add`, `ui:update` and `ui:check`
scripts and runs `ui:check` from `validate`. Consumers can share that
package. A shared package without UI needs no registry of its own.

A shared web package, a workspace package that only web Projects use, joins
the stack of the Projects that use it. Only Projects in a stack count: the
package follows `typescript-astro` when both a Site and an App in those stacks
use it, and a Site in no stack does not move it. A package that a Project other
than a web Project also uses is not a shared web package and stays out of both
web stacks.

See [the stack decision](../adr/0024-scope-each-stack-to-the-projects-that-use-it.md)
for why Sites take precedence.

## Projects and workspaces

Each Project uses at most one stack. Assess a maintained workspace root
independently of its members. A root that only supplies shared configuration
is outside every stack.

With Repo Standards 13, discovery drafts each stack's scope from manifests
and workspaces, one `package.json` per matching Project. The adopting agent
checks the evidence and asks about unresolved cases. New Projects join the
applicable stack. For existing Projects that differ, list the differences
in the handoff and leave them out until a separate migration.

The checks verify pnpm 11, `pnpm-lock.yaml` and an `engines.node` range
limited to Node.js 24 or 26 at the workspace root. They look for oxlint 1 and
Prettier 3 in the Project or workspace root and a `validate` script in
the Project. The web checks add the Astro formatter plugin for Sites and
the shadcn configuration, exact CLI pin and scripts where the UI lives.

For all three stacks, check that required PR jobs together run every step
of `validate` and the development guide names the tools in Setup and
validation. Assess framework, compiler and test runner versions separately.
For web Projects, check generated components, wrappers and themes too.
Projects own their configuration and workflows.

## Future stacks and versions

Other stacks, such as Java with Maven, come when wanted.

Moving a stack to a new major, such as TypeScript 8 or Node.js 28, is a
[breaking standards change](versioning.md). It ships in a breaking release,
batched with other breaking work where possible.
