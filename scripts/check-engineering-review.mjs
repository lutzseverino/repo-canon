#!/usr/bin/env node

import { isDeepStrictEqual } from "node:util";
import { readFileSync } from "node:fs";
import { executedAsScript } from "../vendor/repo-canon/validate.mjs";

/**
 * Exercise oracle, not a reviewer: the operator records source roles and
 * pinned code independently of the reports. Relevance still needs review.
 * @typedef {{ basis: { source: string, quote: string }[], path: string, hunk: string }} Finding
 * @typedef {{ findings: Finding[], ownership?: string, text?: string }} Report
 * @param {{ sources: Record<string, { role: string, text: string }>, code: Record<string, string>, reports: { standards: Report, spec: Report, aggregate: { standards: Report, spec: Report } } }} evidence
 */
export function checkReviewEvidence({ sources, code, reports }) {
  const problems = [];
  for (const axis of ["standards", "spec"]) {
    const report = reports[axis];
    if (!isDeepStrictEqual(report, reports.aggregate[axis]))
      problems.push(`${axis}: aggregate changed the independent report`);
    if (axis === "standards" && !report.ownership?.trim())
      problems.push("standards: missing Ownership assessment");
    for (const [index, finding] of report.findings.entries()) {
      const label = `${axis} finding ${index + 1}`;
      if (!finding.hunk?.trim() || !code[finding.path]?.includes(finding.hunk))
        problems.push(`${label}: missing pinned code evidence`);
      if (finding.basis.length === 0)
        problems.push(`${label}: missing governing evidence`);
      const roles = [];
      for (const { source, quote } of finding.basis) {
        const evidence = sources[source];
        if (
          !["contract", "standard", "smell", "ownership"].includes(
            evidence?.role,
          ) ||
          !quote.trim() ||
          !evidence.text.includes(quote)
        )
          problems.push(`${label}: unsupported citation ${source}`);
        else roles.push(evidence.role);
      }
      if (
        axis === "standards" &&
        roles.length > 0 &&
        roles.every((role) => role === "contract")
      )
        problems.push(`${label}: contract-only finding belongs on Spec`);
      if (axis === "spec" && !roles.includes("contract"))
        problems.push(`${label}: Spec finding lacks a contract clause`);
    }
  }
  return problems;
}

if (import.meta.main ?? executedAsScript(import.meta.url)) {
  const path = process.argv[2];
  if (!path)
    throw new Error("Usage: check-engineering-review.mjs <evidence.json>");
  const problems = checkReviewEvidence(JSON.parse(readFileSync(path, "utf8")));
  if (problems.length) {
    process.stderr.write(`${problems.join("\n")}\n`);
    process.exitCode = 1;
  } else console.log("Review axis evidence: pass");
}
