// The public CLI starts one Git process for every object it reads and lists
// the project's index again for every target, thousands of times in one
// adoption. Answer those two reads from memory. Both answers are exactly
// Git's: an object's name is the hash of its bytes, which the CLI verifies, and
// Git replaces the index file whenever the index changes. Every other command,
// and any read this cannot answer, runs Git.
import childProcess from "node:child_process";
import { lstatSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";

const { spawnSync } = childProcess;
/** @type {Map<string, Map<string, Buffer>>} */
const stores = new Map();
/** @type {Map<string, { identity: string, result: any }>} */
const projectReads = new Map();

// Every object in a Git directory, by "<type> <name>".
function readObjects(gitDirectory, options) {
  const objects = new Map();
  const { status, stdout } = spawnSync(
    "git",
    [gitDirectory, "cat-file", "--batch", "--batch-all-objects"],
    { env: options.env, maxBuffer: 1024 * 1024 * 1024 },
  );
  if (status !== 0) return objects;
  for (let start = 0; start < stdout.length;) {
    const end = stdout.indexOf(10, start);
    const [name, type, size] = stdout.toString("latin1", start, end).split(" ");
    const bytes = stdout.subarray(end + 1, end + 1 + Number(size));
    objects.set(`${type} ${name}`, bytes);
    start = end + 2 + Number(size);
  }
  return objects;
}

function readObject(args, options) {
  const [gitDirectory, command, type, name] = args;
  if (
    args.length !== 4 ||
    !gitDirectory.startsWith("--git-dir=") ||
    command !== "cat-file" ||
    !/^[a-f0-9]{40}$/.test(name) ||
    options?.encoding !== "buffer"
  )
    return undefined;
  const key = `${type} ${name}`;
  if (!stores.get(gitDirectory)?.has(key))
    stores.set(gitDirectory, readObjects(gitDirectory, options));
  const bytes = stores.get(gitDirectory).get(key);
  if (!bytes) return undefined;
  const stdout = Buffer.from(bytes);
  const stderr = Buffer.alloc(0);
  return {
    pid: 0,
    output: [null, stdout, stderr],
    stdout,
    stderr,
    status: 0,
    signal: null,
  };
}

// The reads of a project that one file under `.git` decides. The fixtures fix
// every other input: they switch off global and system configuration, include
// no other configuration file and never move a Git directory.
/** @type {[RegExp, string][]} */
const decidedBy = [
  [/^ls-files --stage -z$/, "index"],
  [/^config (?:--bool|--null --path) --get \S+$/, "config"],
  [/^rev-parse (?:--path-format=absolute )?--git-path \S+$/, "config"],
];

// The file's identity, or undefined where it, or a `.git` directory, is absent.
function fileIdentity(path) {
  try {
    const stat = lstatSync(path, { bigint: true });
    return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join();
  } catch {
    return undefined;
  }
}

function readProject(args, options) {
  const at = args.indexOf("-C");
  if (at < 0) return undefined;
  const read = args.slice(at + 2).join(" ");
  const file = decidedBy.find(([pattern]) => pattern.test(read))?.[1];
  if (!file) return undefined;
  const path = join(args[at + 1], ".git", file);
  const identity = fileIdentity(path);
  if (!identity) return undefined;
  const key = JSON.stringify([args, options?.encoding]);
  const known = projectReads.get(key);
  if (known?.identity === identity) return { ...known.result };
  const result = spawnSync("git", args, options);
  if (!result.error && fileIdentity(path) === identity)
    projectReads.set(key, { identity, result });
  return { ...result };
}

childProcess.spawnSync = /** @type {typeof spawnSync} */ (
  (command, args, options) =>
    (command === "git" &&
      Array.isArray(args) &&
      (readObject(args, options) ?? readProject(args, options))) ||
    spawnSync(command, args, options)
);
syncBuiltinESMExports();
