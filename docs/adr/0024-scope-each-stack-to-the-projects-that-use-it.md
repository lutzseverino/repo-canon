# Scope stacks to Projects

Use disjoint, optional Project scopes for [stacks](../usage/stacks.md).
A profile covers a repository. A single repository can contain a CLI,
a Site and an App with incompatible tool requirements. Even a workspace
root can supply shared facts without being a Project itself.

Leave differing Projects outside the scope until a separate migration.
Changing their toolchain during adoption would hide an application change
inside a standards update.

When a shared web package serves both an in-stack Site and an in-stack
App, give the Site precedence. Its `astro check` limits which TypeScript
versions the package can use. Keep UI integrity checks with the Project
that owns the components. A manifest alone cannot tell whether generated
UI is intact.
