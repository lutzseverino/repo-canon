#!/usr/bin/env node

// Generate the standalone installation from the canonical runtime owners.
// Seam (deferred): runtime packaging and canonical module digests; consumers: 1 (babysit); extract at 3.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const runtimeFiles = [
  "LICENSE",
  "vendor/postern/README.md",
  "vendor/marked/README.md",
  "vendor/parse5/README.md",
  "vendor/postern/postern.mjs",
  "vendor/postern/LICENSE",
  "vendor/marked/marked.esm.js",
  "vendor/marked/LICENSE",
  "vendor/parse5/parse5.esm.js",
  "vendor/parse5/LICENSE.parse5",
  "vendor/parse5/LICENSE.entities",
  "vendor/repo-canon/validate-issue-contract.mjs",
  "operations/lib/canonical-labels.mjs",
  "operations/lib/rendered-markdown.mjs",
  "scripts/issue-contract-sources.mjs",
  "scripts/issue-contract-store.mjs",
];
export const runtimeDirectory = ".agents/skills/babysit/runtime";
export const moduleDigestsFile = "module-digests.json";
export const runtimeModules = runtimeFiles.filter((path) =>
  /\.m?js$/.test(path),
);

export function runtimeModuleDigests(root) {
  const digests = Object.fromEntries(
    runtimeModules.map((path) => [
      path,
      createHash("sha256")
        .update(readFileSync(join(root, path)))
        .digest("hex"),
    ]),
  );
  return `${JSON.stringify(digests, null, 2)}\n`;
}

export function runtimePath(path) {
  return path.replace(/\.js$/, ".mjs");
}

export function runtimeContents(root, path) {
  let contents = readFileSync(join(root, path), "utf8");
  if (path === "scripts/issue-contract-store.mjs") {
    // Reuse the installed skill's connection and check interpretation in cycles.
    contents = contents.replaceAll("../.agents/skills/babysit/", "../../");
  }
  if (path === "vendor/repo-canon/validate-issue-contract.mjs") {
    // Share the installed skill's result-account matching with its own checks.
    contents = contents.replace(
      "../../.agents/skills/babysit/trusted-result-account.mjs",
      "../../../trusted-result-account.mjs",
    );
  }
  if (path.endsWith(".mjs")) {
    // Explicit ESM extensions avoid a package manifest that discovery treats as a Project.
    contents = contents
      .replaceAll('/marked.esm.js"', '/marked.esm.mjs"')
      .replaceAll('/parse5.esm.js"', '/parse5.esm.mjs"');
  }
  return contents;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.slice(2).join(" ") !== "write") {
    console.error("Usage: node scripts/babysit-runtime.mjs write");
    process.exit(1);
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  rmSync(join(root, runtimeDirectory), { recursive: true, force: true });
  for (const path of runtimeFiles) {
    const destination = join(root, runtimeDirectory, runtimePath(path));
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, runtimeContents(root, path));
  }
  writeFileSync(
    join(root, runtimeDirectory, moduleDigestsFile),
    runtimeModuleDigests(root),
  );
}
