// Exercise-only attribution check. The operator judges each claim's meaning and
// selects its verbatim quote; source fields come from the delivered fact sheet.
// This checks association, not the truth of a claim or a production reply format.
import { readFileSync } from "node:fs";
import { marked } from "../../vendor/marked/marked.esm.js";
import { executedAsScript } from "../../vendor/repo-canon/validate.mjs";

/** Required sheet fields per source kind; a command adds any checkout revision. */
const kinds = {
  path: ["revision", "path", "lines", "read"],
  command: ["command", "run"],
  url: ["url", "read"],
};

/** Blocks inside a list item that never share the item's own scope. */
const nested = new Set(["list", "blockquote", "code"]);

/** @param {string} reply */
function scopes(reply) {
  const notes = new Map();
  const body = reply.replace(
    /^\[\^([^\]\s]+)\]:[^\n]*(?:\n[ \t]+[^\n]+)*/gmu,
    (note, id) => {
      notes.set(id, note);
      return "";
    },
  );
  /** @type {string[]} */
  const blocks = [];
  /** @param {ReturnType<typeof marked.lexer>[number][]} tokens */
  const walk = (tokens) => {
    for (const token of tokens) {
      if (token.type === "paragraph" || token.type === "heading")
        blocks.push(token.raw);
      if (token.type === "blockquote") walk(token.tokens);
      if (token.type === "list")
        for (const item of token.items) {
          const own = item.tokens.filter(({ type }) => !nested.has(type));
          blocks.push(own.map(({ raw }) => raw).join(""));
          walk(item.tokens.filter(({ type }) => nested.has(type)));
        }
      if (token.type === "table")
        for (const row of [token.header, ...token.rows])
          blocks.push(row.map((cell) => cell.text).join(" | "));
    }
  };
  walk(marked.lexer(body));
  return blocks.map((text) => ({
    text,
    attributed: text.replace(/\[\^([^\]\s]+)\]/gu, (reference, id) =>
      notes.has(id) ? `${reference} ${notes.get(id)}` : reference,
    ),
  }));
}

/**
 * Whether text cites value without extending a number at either edge, so L3
 * does not match L30.
 * @param {string} text
 * @param {string} value
 */
function cites(text, value) {
  const digit = (/** @type {string | undefined} */ char) =>
    /\d/u.test(char ?? "");
  for (
    let at = text.indexOf(value);
    at !== -1;
    at = text.indexOf(value, at + 1)
  )
    if (
      !(digit(value[0]) && digit(text[at - 1])) &&
      !(digit(value.at(-1)) && digit(text[at + value.length]))
    )
      return true;
  return false;
}

/**
 * Source values are the sheet's required identity, scope and UTC read/run time.
 * One entry per positive or contradicted claim; unsupported claims are judged
 * separately. Never manufacture a quote or select a metadata-only passage.
 * @param {string} reply
 * @param {{quote: string, source?: Record<string, string>}[]} claims
 * @returns {string[]}
 */
export function checkInvestigationReply(reply, claims) {
  const blocks = scopes(reply);
  const errors = [];
  if (!claims.length) errors.push("No supported claims selected");
  for (const { quote, source = {} } of claims) {
    const matches = blocks.filter(({ text }) => quote && text.includes(quote));
    if (matches.length !== 1) {
      errors.push(`Select one unique claim quote: ${quote}`);
      continue;
    }
    const kind = Object.keys(kinds).filter((key) => key in source);
    if (kind.length !== 1)
      errors.push(`${quote}: name one source kind (path, command or url)`);
    else
      for (const field of kinds[/** @type {keyof typeof kinds} */ (kind[0])])
        if (!(field in source)) errors.push(`${quote}: missing ${field}`);
    for (const [field, value] of Object.entries(source))
      if (!value || !cites(matches[0].attributed, value))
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
