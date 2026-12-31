// Runs one part of the test suite, as each CI test job does:
//
//   node scripts/test-part.mjs <part>/<parts>
//
// Every `test/*.test.mjs` file belongs to exactly one part. The slow files
// start first and are spread so the parts finish together.
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { run } from "node:test";
import { spec } from "node:test/reporters";

// How many of a part's files run at once: a hosted runner's processors.
const concurrency = 4;

// About how many seconds each slow file takes on a hosted runner. A missing or
// outdated entry only makes the parts finish less evenly.
export const slowFiles = {
  "repository-wide-orchestrate-updates": 200,
  "babysit-land": 165,
  "check-location-updates": 165,
  "repository-wide-astro-updates": 165,
  "repository-wide-plain-git": 155,
  "babysit-land-replacements": 150,
  "fixture-git-release-updates": 150,
  "babysit-merge": 145,
  "repository-wide-vite-updates": 145,
  "validator-layout-standard": 140,
  "release-check-update": 135,
  "repository-wide-release-updates": 135,
  "repository-wide-fresh": 125,
  "check-location-switches-factory": 110,
  "repository-wide-fresh-web": 110,
  "check-locations-factory": 100,
  "repository-wide-legacy-updates": 95,
  "repository-wide-migration-updates": 95,
  "check-locations-standard": 80,
  "repository-wide-source-updates": 80,
  "babysit-land-refusals": 70,
  "fixture-git-suites": 65,
  "check-location-switches-standard": 65,
  "validator-layout-factory": 65,
  "release-scripts": 65,
  "babysit-destination": 45,
  "babysit-wait": 45,
  "fixture-git-release-scripts": 45,
  "babysit-trusted-config": 45,
  "github-pr-integration-setup": 45,
  "github-operation": 30,
  "pr-metadata": 30,
};
const ordinarySeconds = 5;

const seconds = (name) => slowFiles[name] ?? ordinarySeconds;

export const testDirectory = fileURLToPath(
  new URL("../test/", import.meta.url),
);

/** The name of every test file, without `.test.mjs`. */
export const testNames = () =>
  readdirSync(testDirectory)
    .filter((file) => file.endsWith(".test.mjs"))
    .map((file) => file.slice(0, -".test.mjs".length));

/**
 * Deals each name, slowest first, to the part with the least work so far.
 * @param {string[]} names
 * @param {number} parts
 */
export function deal(names, parts) {
  const dealt = Array.from({ length: parts }, () => ({
    seconds: 0,
    names: /** @type {string[]} */ ([]),
  }));
  for (const name of names
    .toSorted()
    .toSorted((one, other) => seconds(other) - seconds(one))) {
    const part = dealt.reduce((least, next) =>
      next.seconds < least.seconds ? next : least,
    );
    part.seconds += seconds(name);
    part.names.push(name);
  }
  return dealt.map((part) => part.names);
}

if (import.meta.main) {
  const [, part, parts] =
    /^([1-9]\d*)\/([1-9]\d*)$/.exec(process.argv[2] ?? "") ?? [];
  if (!part || Number(part) > Number(parts)) {
    console.error("usage: node scripts/test-part.mjs <part>/<parts>");
    process.exit(1);
  }
  const names = deal(testNames(), Number(parts))[Number(part) - 1];
  console.log(`Test files: ${names.join(" ")}`);
  run({
    files: names.map((name) => `${testDirectory}${name}.test.mjs`),
    concurrency,
  })
    .on("test:fail", () => {
      process.exitCode = 1;
    })
    .compose(spec)
    .pipe(process.stdout);
}
