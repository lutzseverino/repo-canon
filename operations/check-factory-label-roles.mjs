import { lstatSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  factoryLabelRolesPath,
  parseFactoryLabelRoles,
} from "./lib/factory-label-roles.mjs";

try {
  const request = JSON.parse(readFileSync(0, "utf8"));
  if (
    request?.format !== "repo-standards/operation/v2" ||
    request.operation?.phase !== "checks" ||
    typeof request.projectRoot !== "string" ||
    !request.projectRoot
  )
    throw new Error(
      "Factory label-role validation requires a checks operation with a project root.",
    );

  const target = factoryLabelRolesPath;
  const path = join(request.projectRoot, target);
  let status = "passed";
  let message = "No factory label-role overrides are configured.";
  try {
    const directory = lstatSync(dirname(path), { throwIfNoEntry: false });
    if (directory && !directory.isDirectory())
      throw new Error("expected .github to be a directory");
    const entry = directory && lstatSync(path, { throwIfNoEntry: false });
    if (entry) {
      if (!entry.isFile()) throw new Error("expected a regular file");
      parseFactoryLabelRoles(
        new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path)),
      );
      message = `${target} is valid.`;
    }
  } catch (error) {
    status = "failed";
    message = `Correct ${target} to match the factory workflow rules: ${error.message}`;
  }
  process.stdout.write(
    `${JSON.stringify({ format: "repo-standards/result/v2", status, message })}\n`,
  );
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
