import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);

// Release checks also read historical manifests supplied as text.
/** @type {typeof import("yaml").parse} */
export const parseStandards = (...args) => require("yaml").parse(...args);

// Resolve defaults, replacements and exclusions without changing other fields.
export function declarations(root) {
  return resolveDeclarations(
    parseStandards(readFileSync(join(root, "standards.yaml"), "utf8")),
  );
}

export function resolveDeclarations({ defaults, profiles }) {
  const inherited = defaults?.declarations ?? {};
  return Object.fromEntries(
    Object.entries(profiles).map(([name, profile]) => [
      name,
      Object.entries({ ...inherited, ...profile.declarations })
        .filter(([, declaration]) => !declaration.exclude)
        .map(([id, declaration]) => ({ id, ...declaration })),
    ]),
  );
}
