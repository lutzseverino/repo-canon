#!/usr/bin/env node

// Generate babysit's standalone runtime from the canonical owners. Triage's
// readiness command uses the same copy.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const marked = [
  "vendor/marked/README.md",
  "vendor/marked/marked.esm.js",
  "vendor/marked/LICENSE",
];
const parse5 = [
  "vendor/parse5/README.md",
  "vendor/parse5/parse5.esm.js",
  "vendor/parse5/LICENSE.parse5",
  "vendor/parse5/LICENSE.entities",
];
export const runtimeModules = [
  "vendor/postern/postern.mjs",
  "vendor/marked/marked.esm.js",
  "vendor/parse5/parse5.esm.js",
  "vendor/repo-canon/validate-issue-contract.mjs",
  "test/fixtures/issue-contract-v5.schema.json",
  "operations/lib/canonical-labels.mjs",
  "operations/lib/factory-labels.mjs",
  "operations/lib/rendered-markdown.mjs",
  "scripts/issue-contract-sources.mjs",
  "scripts/issue-contract-store.mjs",
];
export const runtimeFiles = [
  ".github/scripts/validate-pr-metadata.mjs",
  "operations/lib/rendered-markdown.mjs",
  ...marked,
  ...parse5,
];
export const runtimeDirectory = ".agents/skills/babysit/runtime";
export const moduleDigestsFile = "module-digests.json";

export function runtimeModuleDigests(root) {
  const digests = Object.fromEntries(
    runtimeModules.map((path) => [
      path,
      createHash("sha256")
        .update(
          readFileSync(join(root, path), "latin1").replaceAll("\r\n", "\n"),
          "latin1",
        )
        .digest("hex"),
    ]),
  );
  return `${JSON.stringify(digests, null, 2)}\n`;
}

export function runtimePath(path) {
  return path.replace(/\.js$/, ".mjs");
}

export function runtimeContents(root, path) {
  const contents = readFileSync(join(root, path), "utf8");
  if (!path.endsWith(".mjs")) return contents;
  // Explicit ESM extensions avoid a package manifest that discovery treats as a Project.
  return contents
    .replaceAll('/marked.esm.js"', '/marked.esm.mjs"')
    .replaceAll('/parse5.esm.js"', '/parse5.esm.mjs"');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.slice(2).join(" ") !== "write") {
    console.error("Usage: node scripts/babysit-runtime.mjs write");
    process.exit(1);
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const directory = join(root, runtimeDirectory);
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  for (const path of runtimeFiles) {
    const destination = join(directory, runtimePath(path));
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, runtimeContents(root, path));
  }
  writeFileSync(join(directory, moduleDigestsFile), runtimeModuleDigests(root));
}
