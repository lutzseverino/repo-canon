#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { resolvedLocalPath } from "../operations/lib/local-markdown-links.mjs";
import { interpretMarkdown } from "../operations/lib/rendered-markdown.mjs";
import { declarations } from "./standards-declarations.mjs";
import { files } from "./upstream-bases.mjs";

const upstream = new Set([
  "adopt-repository-standards",
  "repository-standards",
]);
const hosts =
  /\bT3 Code\b|\bT3(?:\b|code)|\bt3_|\bt3:|\bClaude Code\b|\bClaude Desktop\b|\bCodex\b|\bOpenCode\b|\bWindsurf\b|\bGitHub Copilot\b|\bGemini CLI\b/i;
// Lowercase cursor is ordinary pagination vocabulary.
const cursorHost = /\bCursor\b/;
// Commands skills run "with" or "through", which look like skill names.
const commands = new Set(["adopt", "bash", "curl", "grep", "show"]);

function* dependencies(file, text, isSkill) {
  let targets;
  if (file.endsWith(".md")) {
    // Examples in fenced blocks do not call skills.
    const prose = text.replace(/^ *(`{3,}|~{3,}).*\n[\s\S]*?^ *\1 *$/gm, "");
    for (const [, command, skill] of prose.matchAll(
      /\b(?:use|call|start|run|invoke)\s+`?\/([a-z][\w-]*)(?=[\s`.,;]|$)|`\/([a-z][\w-]*)`\s+skill\b/gi,
    ))
      yield { name: command ?? skill, slash: true };
    // Any mention of a skill needs it installed. A name no skill has is a
    // mistake only where the wording calls it.
    const called = new Set(
      [
        ...prose.matchAll(
          /\b(?:use|call|with|through)\s+`([a-z0-9][\w-]*)`|`([a-z0-9][\w-]*)`\s+skill\b/gi,
        ),
      ].map(([, before, after]) => before ?? after),
    );
    for (const [, name] of prose.matchAll(/`([a-z0-9][\w-]*)`/g))
      if (isSkill(name)) called.add(name);
    for (const name of called)
      if (!upstream.has(name) && !commands.has(name)) yield { name };
    targets = interpretMarkdown(text).content.text().links;
  } else {
    targets = [
      ...text.matchAll(
        /(?:\bfrom\s+|\bimport\s*\(?\s*)["'](\.\.\/[^"']+)["']/g,
      ),
    ].map(([, path]) => path);
  }
  for (const target of targets) {
    const path = resolvedLocalPath(file, target);
    if (!path) continue;
    const [name, ...parts] = path.split("/");
    if (name !== file.split("/")[0]) yield { name, path: parts.join("/") };
  }
}

/**
 * Check relative paths at their installed locations, including references
 * nested below the entry point and imports from sibling commands.
 * @param {string} directory
 * @param {string} name
 * @param {Set<string>} [installed]
 */
export function skillProblems(directory, name, installed) {
  const problems = [];
  const isSkill = (/** @type {string} */ owner) =>
    owner !== name && existsSync(join(dirname(directory), owner, "SKILL.md"));
  for (const file of files(directory)) {
    if (!/\.(?:md|ya?ml|json|mjs|js|sh|txt|html)$/.test(file)) continue;
    const text = readFileSync(join(directory, file), "utf8");
    const where = posix.join(name, file);
    const host = hosts.exec(text) ?? cursorHost.exec(text);
    if (host) {
      const line = text.slice(0, host.index).split("\n").length;
      problems.push(`${where}:${line}: names the host ${host[0]}`);
    }
    if (file === "CREDITS.md" || file.startsWith("runtime/")) continue;
    for (const { name: owner, path, slash } of dependencies(
      where,
      text,
      isSkill,
    )) {
      const sibling = join(dirname(directory), owner);
      if (slash || path === "SKILL.md")
        problems.push(`${where}: call ${owner} by name`);
      else if (owner !== name && !isSkill(owner))
        problems.push(`${where}: missing skill ${owner}`);
      else if (installed && !installed.has(owner))
        problems.push(`${where}: ${owner} is not installed`);
      else if (path !== undefined && !existsSync(join(sibling, path)))
        problems.push(`${where}: broken link to ${owner}/${path}`);
    }
  }
  return problems;
}

export function checkSkillDependencies(root) {
  const problems = [];
  for (const [profile, selected] of Object.entries(declarations(root))) {
    const skills = selected.filter(({ kind }) => kind === "skill");
    const installed = new Set(skills.map(({ name }) => name));
    for (const { name, source } of skills) {
      const directory = join(root, source);
      if (!existsSync(join(directory, "SKILL.md")))
        problems.push(`${profile}: missing ${source}/SKILL.md`);
      for (const problem of skillProblems(directory, name, installed))
        problems.push(`${profile}: ${problem}`);
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== "check") {
    console.error("Usage: node scripts/skill-dependencies.mjs check");
    process.exit(1);
  }
  const problems = checkSkillDependencies(
    fileURLToPath(new URL("..", import.meta.url)),
  );
  for (const problem of problems) console.error(problem);
  process.exitCode = problems.length ? 1 : 0;
}
