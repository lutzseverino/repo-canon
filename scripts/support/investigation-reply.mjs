// Exercise-only attribution check. The operator judges each claim's meaning and
// selects its verbatim quote; source fields come from the delivered fact sheet.
// This checks association, not the truth of a claim or a production reply format.
import { readFileSync } from "node:fs";
import { marked } from "../../vendor/marked/marked.esm.js";
import { executedAsScript } from "../../vendor/repo-canon/validate.mjs";

/** @param {string} reply */
function scopes(reply) {
  const notes = new Map();
  const body = reply.replace(
    /^\[\^([\w-]+)\]:[^\n]*(?:\n[ \t]+[^\n]+)*/gmu,
    (note, id) => {
      notes.set(id, note);
      return "";
    },
  );
  const blocks = [];
  for (const token of marked.lexer(body)) {
    if (token.type === "paragraph") blocks.push(token.raw);
    if (token.type === "list")
      for (const item of token.items) blocks.push(item.raw);
    if (token.type === "table")
      for (const row of token.rows)
        blocks.push(row.map((cell) => cell.text).join(" | "));
  }
  return blocks.map((text) => ({
    text,
    attributed: text.replace(/\[\^([\w-]+)\]/gu, (reference, id) =>
      notes.has(id) ? `${reference} ${notes.get(id)}` : reference,
    ),
  }));
}

/**
 * Source values are the sheet's required identity, scope and UTC read/run time.
 * One entry per positive or contradicted claim; unsupported claims are judged
 * separately. Never manufacture a quote or select a metadata-only passage.
 * @param {string} reply
 * @param {{quote: string, source: Record<string, string>}[]} claims
 * @returns {string[]}
 */
export function checkInvestigationReply(reply, claims) {
  const blocks = scopes(reply);
  const errors = [];
  if (!claims.length) errors.push("No supported claims selected");
  for (const { quote, source } of claims) {
    const matches = blocks.filter(({ text }) => quote && text.includes(quote));
    if (matches.length !== 1) {
      errors.push(`Select one unique claim quote: ${quote}`);
      continue;
    }
    if (!Object.keys(source).length) errors.push(`No source fields: ${quote}`);
    for (const [field, value] of Object.entries(source))
      if (!value || !matches[0].attributed.includes(value))
        errors.push(`${quote}: unbound ${field} (${value})`);
  }
  return errors;
}

if (executedAsScript(import.meta.url)) {
  const [replyPath, claimsPath, ...extra] = process.argv.slice(2);
  if (!replyPath || !claimsPath || extra.length)
    throw new Error(
      "Usage: node scripts/support/investigation-reply.mjs <reply.md> <claims.json>",
    );
  const errors = checkInvestigationReply(
    readFileSync(replyPath, "utf8"),
    JSON.parse(readFileSync(claimsPath, "utf8")),
  );
  if (errors.length) {
    process.stderr.write(`${errors.join("\n")}\n`);
    process.exitCode = 1;
  } else process.stdout.write("Claim-associated citations: pass\n");
}
