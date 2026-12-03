import { credentialRefused, LandingStop } from "./land-deadline.mjs";
import { pages, pinnedFiles, requestData } from "./platform.mjs";
import { runtimeModule } from "./runtime-module.mjs";

const { readSelectedIssueContract } =
  /** @type {typeof import("../../../vendor/repo-canon/validate-issue-contract.mjs")} */ (
    await import(runtimeModule("vendor/repo-canon/validate-issue-contract.mjs"))
  );
const { interpretMarkdown } =
  /** @type {typeof import("../../../operations/lib/rendered-markdown.mjs")} */ (
    await import(runtimeModule("operations/lib/rendered-markdown.mjs"))
  );

const designation =
  /^(?:(?:the )?(?:owner|maintainer)(?:['’]s)?[ -](?:review|approval) is required|this (?:change|pull request|PR|ticket) requires (?:the )?(?:owner|maintainer)(?:['’]s)? (?:review|approval)|(?:the )?(?:owner|maintainer) (?:must|shall|needs? to|has to) (?:review|approve) (?:(?:this|the) (?:change|pull request|PR|implementation)|before merg(?:e|ing)))\b/im;
const ownerField =
  /^owner[ -]review(?: (?:requirement|designation))?:[ \t]*(?![ \t]|not required\b|none\b|optional\b)\S/im;
const ownerStates = new Set(["state:owner", "state:grill", "state:reporter"]);
const factoryAction =
  /<!-- scriptorium:action \{[^\r\n]*"occasion":"stop:[^"\r\n]+"\} -->\s*$/;
const decision =
  /^(?:✅\s+[^\n]*\b(?:settled|answered|resolved|approved)\b|(?:use|choose|proceed with|go ahead with|approved|agreed|I (?:approve|agree|choose|decided))\b)/i;

function visible(body, { contract = false } = {}) {
  const options = { additionalNonRenderedElements: ["blockquote", "pre"] };
  let document = interpretMarkdown(body ?? "", options);
  if (contract) {
    const intake = document.markdownHeadings.find(
      ({ name, level }) => level === 2 && /^original request$/i.test(name),
    );
    if (intake)
      document = interpretMarkdown(
        body.replace(/\r\n?/g, "\n").slice(0, intake.index),
        options,
      );
  }
  const { text, links } = document.content.text({
    includeCode: true,
    blockBreaks: true,
  });
  const prose = document.content.elements
    .filter(({ type }) => type === "text" || type === "heading")
    .map(({ text }) => text)
    .join(" ")
    .trim();
  return { text: text.trim(), links, prose };
}

function sameLink(one, other) {
  return one.replace(/\/$/, "").toLowerCase() === other.toLowerCase();
}

function conversation(comments, url) {
  return comments.map((comment) => ({
    ...comment,
    ...visible(comment.body),
    url: `${url}#issuecomment-${comment.id}`,
  }));
}

function verifyQuestions(comments, label) {
  for (const question of comments) {
    if (
      !/^👤\s/u.test(question.text) ||
      question.author_association === "OWNER" ||
      (factoryAction.test(question.body) &&
        question.text.includes("The factory waits in"))
    )
      continue;
    const answered = comments.some(
      (comment) =>
        comment.author_association === "OWNER" &&
        BigInt(comment.id) > BigInt(question.id) &&
        decision.test(comment.prose) &&
        !comment.text.split("\n", 1)[0].includes("?") &&
        comment.links.some((target) => sameLink(target, question.url)),
    );
    if (!answered)
      throw new LandingStop(
        "owner",
        `${label} has an owner question. Record its disposition before landing.`,
        question.url,
      );
  }
}

function recordedApproval(comments, head) {
  const approval =
    /\b(?:owner(?:['’]s)? approval|owner approved|approved (?:current |this |the )?head)\b/i;
  return comments.flatMap(({ text, links }) => {
    const heads = new Set(text.match(/\b[a-f0-9]{40}\b/gi));
    return heads.size === 1 && heads.has(head) && approval.test(text)
      ? links
      : [];
  });
}

export async function verifyOwnerEvidence(
  connection,
  pull,
  { issues, configuration, deliveryItems, requireApproval, connectRepository },
) {
  const descriptor = `/repos/${connection.repository.path}`;
  const commentsFor = async (source, number) =>
    (
      await pages(
        source,
        `/repos/${source.repository.path}/issues/${number}/comments?per_page=100`,
      )
    ).flat();
  const comments = conversation(
    await commentsFor(connection, pull.number),
    pull.url,
  );
  verifyQuestions(comments, "The PR");
  const designatedSources = [];
  if (
    deliveryItems.some((item) => {
      const { text } = visible(item.markdown);
      return ownerField.test(text) || designation.test(text);
    })
  )
    designatedSources.push(
      `${pull.url}#delivery`,
      `${pull.url}#user-content-delivery`,
    );

  const contractModes = new Map();
  for (const { number, repository, labels } of issues) {
    const key = repository.toLowerCase();
    const local = key === connection.repository.path.toLowerCase();
    const url = `https://github.com/${repository}/issues/${number}`;
    if (labels.some((label) => ownerStates.has(label)))
      throw new LandingStop(
        "owner",
        `Issue #${number} needs a decision. Resolve it before landing.`,
        url,
      );
    const source = local ? connection : connectRepository(repository);
    let contract;
    try {
      const discussion = await commentsFor(source, number);
      verifyQuestions(conversation(discussion, url), `Issue #${number}`);
      const issue = await requestData(source, {
        path: `/repos/${source.repository.path}/issues/${number}`,
      });
      if (typeof issue?.body !== "string" && issue?.body !== null)
        throw new Error("The issue body could not be read.");
      if (!contractModes.has(key)) {
        const { files } = await pinnedFiles(
          source,
          { contractSources: ".github/issue-contracts.json" },
          local ? configuration : undefined,
        );
        contractModes.set(key, files.contractSources);
      }
      contract = await readSelectedIssueContract(
        source,
        { ...issue, number },
        discussion,
        contractModes.get(key),
      );
    } catch (error) {
      if (error instanceof LandingStop || credentialRefused(error)) throw error;
      throw new LandingStop(
        "owner",
        `Could not select the implementation contract on issue #${number}: ${error.message}`,
        url,
      );
    }
    const { text } = visible(contract.body, { contract: true });
    if (designation.test(text) || ownerField.test(text))
      designatedSources.push(
        contract.type === "comment"
          ? `${url}#issuecomment-${contract.comment.id}`
          : url,
      );
  }
  if (!designatedSources.length) return;
  if (
    !comments.some(
      ({ text, links }) =>
        (designation.test(text) || ownerField.test(text)) &&
        links.some((target) =>
          designatedSources.some((source) => sameLink(target, source)),
        ),
    )
  )
    throw new LandingStop(
      "owner",
      "Record the owner-review designation and link its current contract or Delivery source before landing.",
      pull.url,
    );
  if (!requireApproval) return;
  const sources = recordedApproval(comments, pull.headCommit);
  const ownerComments = comments.filter(
    (comment) => comment.author_association === "OWNER",
  );
  const ownerReviews = (
    await pages(
      connection,
      `${descriptor}/pulls/${pull.number}/reviews?per_page=100`,
    )
  )
    .flat()
    .filter(
      (review) =>
        review.author_association === "OWNER" &&
        review.commit_id === pull.headCommit &&
        ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(review.state),
    );
  const review = ownerReviews.at(-1);
  const approvedByReview =
    review?.state === "APPROVED" &&
    sources.some((source) =>
      sameLink(source, `${pull.url}#pullrequestreview-${review.id}`),
    );
  const approvedByComment =
    (!review || review.state === "APPROVED") &&
    ownerComments.some(
      ({ url, text }) =>
        sources.some((source) => sameLink(source, url)) &&
        text.includes(pull.headCommit) &&
        /^(?:✅\s*)?(?:I approve|Approved|Owner approval granted)\b/im.test(
          text,
        ),
    );
  if (!approvedByReview && !approvedByComment)
    throw new LandingStop(
      "owner",
      "Recorded owner approval is required on the exact current head. Link the owner's approval and name the full head SHA.",
      pull.url,
    );
}
