#!/usr/bin/env node

// Generate the standalone installation from the canonical runtime owners.
// Seam (deferred): runtime packaging and canonical module digests; consumers: 4 (babysit, triage, review, orchestrate); extract at 3.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const postern = [
  "vendor/postern/README.md",
  "vendor/postern/postern.mjs",
  "vendor/postern/LICENSE",
];
const marked = [
  "vendor/marked/README.md",
  "vendor/marked/marked.esm.js",
  "vendor/marked/LICENSE",
];
export const runtimeFiles = [
  "LICENSE",
  ...postern,
  ...marked,
  "vendor/parse5/README.md",
  "vendor/parse5/parse5.esm.js",
  "vendor/parse5/LICENSE.parse5",
  "vendor/parse5/LICENSE.entities",
  "vendor/repo-canon/validate-issue-contract.mjs",
  "test/fixtures/issue-contract-v5.schema.json",
  "operations/lib/canonical-labels.mjs",
  "operations/lib/rendered-markdown.mjs",
  "scripts/issue-contract-sources.mjs",
  "scripts/issue-contract-store.mjs",
];
const metadataValidator = ".github/scripts/validate-pr-metadata.mjs";
const babysit = ".agents/skills/babysit";
const resolver = `${babysit}/runtime-module.mjs`;
const platform = `${babysit}/platform.mjs`;
export const skillRuntimeFiles = {
  babysit: [...runtimeFiles, metadataValidator],
  triage: [
    ...runtimeFiles,
    "operations/lib/factory-labels.mjs",
    platform,
    `${babysit}/required-checks.mjs`,
    `${babysit}/trusted-result-account.mjs`,
    resolver,
  ],
  review: [
    "LICENSE",
    ...postern,
    ...marked,
    platform,
    `${babysit}/review-outcome.mjs`,
    `${babysit}/owner-gates.mjs`,
    resolver,
  ],
  orchestrate: ["LICENSE", ...postern, platform, resolver],
};
export const runtimeDirectory = ".agents/skills/babysit/runtime";
export const moduleDigestsFile = "module-digests.json";
export const runtimeModules = skillRuntimeFiles.babysit.filter((path) =>
  /\.(?:m?js|json)$/.test(path),
);

export function canonicalModules(skill) {
  if (skill === "babysit") return runtimeModules;
  // The canonical platform also selects a matched set. Check its complete
  // set before choosing it, so validator and transport share class identity.
  return [
    ...new Set([
      ...runtimeModules,
      `${runtimeDirectory}/${moduleDigestsFile}`,
      ...skillRuntimeFiles[skill].filter((path) => /\.m?js$/.test(path)),
    ]),
  ];
}

export function runtimeModuleDigests(root, skill = "babysit") {
  const digests = Object.fromEntries(
    canonicalModules(skill).map((path) => [
      path,
      createHash("sha256")
        .update(readFileSync(join(root, path)))
        .digest("hex"),
    ]),
  );
  return `${JSON.stringify(digests, null, 2)}\n`;
}

export function runtimePath(path) {
  if (path === resolver) return "runtime-module.mjs";
  return path.replace(/\.js$/, ".mjs");
}

export function runtimeContents(root, path, skill = "babysit") {
  let contents = readFileSync(join(root, path), "utf8");
  if (path === "scripts/issue-contract-store.mjs" && skill === "babysit") {
    // Reuse the installed skill's connection and check interpretation in cycles.
    contents = contents.replaceAll("../.agents/skills/babysit/", "../../");
  }
  if (
    path === "vendor/repo-canon/validate-issue-contract.mjs" &&
    skill === "babysit"
  ) {
    // Share the installed skill's result-account matching with its own checks.
    contents = contents.replace(
      "../../.agents/skills/babysit/trusted-result-account.mjs",
      "../../../trusted-result-account.mjs",
    );
  }
  if (path === resolver) {
    // The resolver lives in runtime/ for a consumer of a copied helper set.
    contents = contents
      .replace("./runtime/module-digests.json", "./module-digests.json")
      .replace(
        'import.meta.dirname, "..", "..", ".."',
        'import.meta.dirname, "..", "..", "..", ".."',
      )
      .replace("./runtime/${path", "./${path");
  } else if (path.startsWith(`${babysit}/`)) {
    contents = contents.replace(
      '"./runtime-module.mjs"',
      '"../../../runtime-module.mjs"',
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
  for (const [skill, sources] of Object.entries(skillRuntimeFiles)) {
    const directory = join(root, ".agents/skills", skill, "runtime");
    rmSync(directory, { recursive: true, force: true });
    for (const path of sources) {
      const destination = join(directory, runtimePath(path));
      mkdirSync(dirname(destination), { recursive: true });
      writeFileSync(destination, runtimeContents(root, path, skill));
    }
    writeFileSync(
      join(directory, moduleDigestsFile),
      runtimeModuleDigests(root, skill),
    );
  }
}
