# Comment rules

These rules cover everything an agent posts on issues and pull requests:
comments, reviews, review-thread replies and the bodies of issues it files, on
any account, the factory App's included. They apply to all work in the
repository, including tracker work that changes no file. Pull request titles
and bodies and commit messages follow the contribution guide's titles, commits
and attribution rules instead, except the body's Delivery subsection, which
[Delivery records](#delivery-records) shapes.

## Occasions

Any agent, whichever account it uses, and the factory post only on these
occasions, and only to record a decision, an outcome, or a question that needs
an answer, never to narrate progress. Ordinary issue records use the applicable
[factory pass](#factory-comments) or [hand summary](#hand-summaries); the table
below identifies occasions, not a requirement for a fresh comment each time.
A worker handoff goes into the body's Delivery subsection.
The planning rules, contribution guide, `github-repository-configuration` rules
and, where installed, `factory-workflow` rules say when each occasion arises;
these rules say what the post holds:

| Occasion                                         | Where                                       | Shape                                                               |
| ------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------------- |
| Agent Brief, triage notes and reporter questions | The issue or external PR being triaged      | [Disclaimers](#disclaimers)                                         |
| Specification or ticket publication notice       | Its intake issue or parent specification    | [Hand summaries](#hand-summaries) and [Disclaimers](#disclaimers)   |
| A question only the owner can answer             | Its issue, or its PR for work without one   | [Owner questions](#owner-questions)                                 |
| An answer, or a recorded owner decision          | The issue the question or decision concerns | [Owner questions](#owner-questions) and [Disclaimers](#disclaimers) |
| A contract-review verdict                        | The contract's issue                        | [Disclaimers](#disclaimers)                                         |
| A stop without a pull request or question        | Its issue                                   | [Stop notes](#stop-notes)                                           |
| A superseded issue's fate                        | The superseded issue                        | [Fates](#fates)                                                     |
| New evidence on an existing finding              | The finding's issue                         | [Fates](#fates)                                                     |
| An internal review round                         | The pull request                            | [Reviews](#reviews)                                                 |
| A fix or a reasoned decline of a finding         | The finding's review thread                 | [Review-thread replies](#review-thread-replies)                     |
| A review request                                 | The pull request                            | [Review request comments](#review-request-comments)                 |
| A reached delivery gate                          | The PR or its issue                         | GitHub rules' Delivery gates and [Disclaimers](#disclaimers)        |
| A worker handoff                                 | The pull request body's Evidence section    | [Delivery records](#delivery-records)                               |
| An owner-review designation or approval          | The pull request                            | [Delivery records](#delivery-records)                               |
| A reconstruction conflict resolution             | The pull request                            | [Delivery records](#delivery-records)                               |
| A configured reviewer that did not review a head | The pull request                            | [Delivery records](#delivery-records)                               |
| Adoption check outcomes                          | The adoption pull request                   | [Findings](#findings)                                               |
| A filed issue                                    | Its body                                    | [Disclaimers](#disclaimers) and [Findings](#findings)               |
| The factory's run, action and close comments     | The issue it runs, or the parent it closes  | [Factory comments](#factory-comments)                               |

## Lead line

Every comment, review, review-thread reply and Agent Brief starts with its lead
line, except a [review request comment](#review-request-comments), whose
section fixes its first line. Other issue bodies follow their issue form or
contract shape. The lead line is a status marker, then the
state or verdict in bold, optionally followed by facts after a middle dot
(`·`), and, only when a person must act, who must do what:

```markdown
✅ **Ready for implementation** · code-bound · priority low
👤 **Owner decides the retry limit** · @owner, answer on this issue
```

A message that names nobody needs nobody; never write that nothing is needed.
Address a person who must act by mention or by name. A question a person must
answer goes in the lead line itself.

## Status markers

The status markers are this fixed set, and the issue-contract workflow reads
an Agent Brief's lead line by them:

| Marker | Meaning             |
| ------ | ------------------- |
| ✅     | done, pass or fixed |
| 🔄     | running             |
| ⏸️     | paused              |
| ❌     | failed              |
| 🔁     | handed back or open |
| 👤     | a person must act   |
| ⬜     | not started         |
| ⏭️     | skipped             |
| ↗️     | filed elsewhere     |

A marker appears only in a lead line or a status cell, always beside a word,
and never beside a checkbox. Checkboxes stay for real checklists, such as
acceptance criteria.

## Layout

- **Collapse** notes and evidence behind `<details>`, whose `<summary>` states
  the facts a decision needs, never "More" or "Details". Owner questions,
  inferred intent and anything a person must act on or may veto stay visible.
- **Link** to text that exists elsewhere instead of copying it.
- **Alerts** appear only when a person must act (`> [!IMPORTANT]`) or a run
  failed (`> [!CAUTION]`).
- **No Mermaid** in comments; pull request bodies may keep it.
- **Limits**: the lead line holds at most 100 characters, not counting link
  URLs. Outside `<details>`, keep to about 10 lines of prose; tables,
  checklists and an Agent Brief's fields do not count. Put anything longer
  behind a link, such as the pull request body, a log or a file.

## Disclaimers

Every agent-written comment, review-thread reply and agent-filed issue body
ends with the disclosure footer as its last visible line:

```markdown
<sub>Generated by AI</sub>
```

During triage, use the triage variant instead:

```markdown
<sub>Generated by AI during triage</sub>
```

In a body-mode Agent Brief, the footer goes directly before
`## Original request`, so the preserved Original request stays verbatim
exactly once at the body's end. A [review](#reviews) carries its disclosure as
its record says.

For one release, the issue-contract workflow also accepts the former leading
triage disclaimer before an Agent Brief, alone or before its lead line, as the
`github-repository-configuration` rules' Agent Brief section says:

<!-- prettier-ignore -->
```markdown
> *This was generated by AI during triage.*
```

A factory run's run result body carries no footer or disclaimer: the factory
posts it in a frame that carries its own disclosure, and these rules neither
read nor restate that frame. A review request comment carries no disclosure,
as [Review request comments](#review-request-comments) says. Pull request
titles and bodies carry none.

## Secrets

Comments, reviews, issue and pull request titles, and their bodies never
contain secret, token, or credential values. Write `<REDACTED>` in their place.

## Owner questions

Record a question only the owner can answer in the applicable factory pass or
hand summary, linking the open pull request when there is one. Without an
applicable pass or owning hand-summary operator, post one question comment on
its issue. Work without an issue asks on its pull request instead. Follow
the planning rules' owner-question handoff after posting.

An answer or recorded decision answers only the question asked, in at most 150
words, and links a decision already recorded in a repository instead of
quoting it.

## Stop notes

An agent that stops without a pull request and without an owner question
records its lead line and one short paragraph explaining why it stopped in the
applicable pass or hand summary; otherwise it posts that note on the issue. Never paste log output, environment values or tokens into that note: the
repository and repositories adopting these rules may be public.

## Fates

A superseded issue's fate is one comment on that issue, linking the
superseding specification, with one plain text `Fate:` line:

<!-- prettier-ignore -->
```markdown
✅ **Fate recorded**

Fate: <closed as superseded | rescoped | kept, with a one-line reason>
Source: <link to the superseding specification>

<sub>Generated by AI</sub>
```

A `closed as superseded` fate also closes the issue.

New evidence on an existing finding is one comment on its issue, linking the
evidence's source.

## Reviews

Only `babysit` posts a round, as a pull request review on the assessed
head. Report its decisions on both conclusions under planning's Review
rule. Keep declines and reasons in evidence or the relevant thread.

<!-- prettier-ignore -->
```markdown
🔁 **Round 1 hands back: 1 open finding, 1 fixed.** Implement fixes the open ones on this PR.

**Standards** ✅ Pass · **Spec** ❌ Fail, <note>

| Axis | Where | Finding | State |
| ---- | ----- | ------- | ----- |
| Spec | `<path>:<line>` | <criterion, then the finding> | 🔁 Open |
| Standards | `<path>:<line>` | <criterion, then the finding> | ✅ Fixed in <commit> |
| Standards | `<path>:<line>` | <criterion, then the finding> | ↗️ Filed <issue> |

<sub>Generated by AI · round 1 · head <full head SHA></sub>
```

A round holds exactly when no row is Open. Lead with
`✅ **Round N holds: no findings.** Merging.` or use
`no open findings, <n> fixed` for fixes. This replaces a merge comment.
Use 🔁 for hand-back, ❌ for failure and 👤 for a grill.
An axis fails exactly when it has an Open row. Notes after a comma are optional.

Omit the table without findings. Otherwise use one row per finding with
code-formatted `path:line`, a criterion number or clause and contract
(`Criterion: none.` if absent), and a state as shown. Fixed requires a
commit ID or link. Filed identifies the issue under planning's Findings or,
in a factory run, the finding returned to the host.

Optional evidence goes behind `<details>`. End with the disclosure, round
and full head SHA, without provider or model. Fences, quotes, HTML comments
and unfilled placeholders supply no evidence. On failed merge follow the
installed factory stop rules and name the issue's next state.

For one release, readers also accept the former record's `Head:`,
`Standards:`, `Spec:`, `Fixed:` and `Findings:` lines, each once, with
`path:line` finding items. Post only the shape above.

For an unchanged-head reassessment after a settled contract finding, update
the existing review with the actual reassessed outcomes. In the Spec note,
name the resolved finding, link the recorded decision and drop its row. Retain
the previous assessment as quoted history below the footer so the finding
stays traceable without remaining open.

A finding may also open a review thread on its line. Findings and their fix
discussion stay on the pull request, in reviews and review threads.

## Review-thread replies

Answer each review thread in that thread, with its fix or a reasoned decline
as the contribution guide's Merging section requires.

## Review request comments

Write the configured reviewer's request phrase only in a comment that requests
a review. That comment holds exactly the `request.comment` of the reviewer file
that the `github-repository-configuration` rules describe, with no disclosure.
The phrase never appears in prose, quotations, or code spans in any other
comment, issue or pull request title, or body. To mention the request, describe
it as "the review request comment".

## Delivery records

A worker handoff is the pull request body's delivery record: a `### Delivery`
subsection at the end of its Evidence section. The implementing worker writes
it when opening the pull request, updates it on every push so it describes the
current head, and posts no delivery-record comment:

```markdown
### Delivery

- **Head:** <full head SHA>
- **Required checks:** <names and outcomes> · <location> · `<required command>` · declaration <trusted revision>
- **Validation:** <commands run and their outcomes>
- **Findings:** <None, or each out-of-scope note and issue opened for one>
```

Add a line for internal review outcomes, an owner-review requirement with its
source, or a refused read the run continued past, with the record the
contribution guide's Credentials section requires, whenever one applies. Link
opened issues without closing keywords, so the merge closes none of them. An
adoption pull request's body stays its adoption record, so its worker handoff
is one pull request comment holding the same record.

Each other delivery record that the `github-repository-configuration` or
`factory-workflow` rules require is one pull request comment:

- A conflict-resolution record names, for every resolved file, what each side
  contributed and confirms both were kept, any recomputed derived value and
  the command or check that produced it, and why no choice between the sides
  was needed.
- An owner-review designation record names the designation and its source. An
  approval record names the approval's source and the full head SHA it
  approves.
- When the configured reviewer did not review the head being merged, the
  merging agent records that and why. For a head with no request after its
  push, it says whether the request rule required none or the bound was reached.

## Findings

Out-of-scope notes go where the planning rules' Findings section says,
never in a comment of their own. An adoption pull request's check-outcomes
comment holds what its adoption rules list. A review lists an issue it opens as
a [Filed row](#reviews), and a factory-filed issue's body cites its filing run.

## Hand summaries

Read the issue and its comments. For ordinary hand questions, answers,
decisions, stops, triage notes and publication notices, reuse one summary
per issue. Find it by its issue link and ownership statement. Verify
its author and your edit authority. Create a summary only if none exists
and you own future updates. Keep hand content out of factory comments and
accepted issue bodies.

Before adding a question, establish a staffed handoff carrying the
summary permalink to the recipient. An edited mention alone cannot do this.
If nobody owns updates, authority is unclear or the edit cannot reach the
recipient, use the separate comment occasion above. Report any delivery gap.

Reread before editing. Name the operator. Keep stable entry links and
dated, attributed history, including stops and their answers. Lead with the current action
and give the exact answer path for a question. Cite dated decisions and
the grant or role rule for any authority exercised. Link published contracts
from notices and link superseded entries and replacements both ways.
On GitHub, an anchor like `<a name="hand-42-entry-2"></a>` renders as
`#user-content-hand-42-entry-2`. Read back the published summary to verify
its ID, history and rendered links.

## Separate evidence

Follow the validator's selected source and publication mode. Keep the
prepared-mode Agent Brief, trusted validator notice, factory's unedited
readiness attestation and applicable exact-body proof separate, with fields
and markers where their readers require them. Trust checks authenticate
their author, identity or unedited revision. Each passing or failing hand
Accept-mode verdict also gets its own record for the exact revision.
Link evidence from the pass or hand summary. If you cannot edit the
summary, give its operator the permalink. Readiness label events, native PR
reviews, threads and checks retain their own resources and authority.

## Embedded examples

An ordinary record must never look like a Brief, contract, result, hold or
action to a reader. Raw-line readers can see markers inside `<details>` and
code fences. For an essential example, escape `&` first as `&amp;`, then
`<`, `>` and `#` as `&lt;`, `&gt;` and `&#35;`. Fence the escaped payload
with more backticks than its longest run, at least three.

Before posting an example, compare the authenticated records with and without
the draft using all supported contract, result and attestation readers.
Selection, revision, readiness, evidence and feedback destination must stay
unchanged. If verification fails or a reader or input is unavailable, link
the evidence instead. Links alone need no verification run.

## Factory comments

The consolidated path applies only when installed rules support it, the
deployment preserves the documented observable semantics of `{result}`, `{link}`,
`comments.action` and `results --author` v1 for its consumers, an established
staffed handoff route exists, and live acceptance verifies both that handoff and
reporter-pointer receipt, fresh-reply pickup and pilot recovery before rollout.
Until every predicate holds, retain the legacy path below; incompatible
templates or readers keep the affected deployment legacy. An outside-consumer
breaking change requires its own owner decision before release. Canon's adoption
guide describes verification and leaving this compatibility window. Canon owns comment occasions, shapes
and evidence authority; Scriptorium owns its run frame, publication, recovery,
delivery and deduplication. Canon reads no factory state.

On the qualifying path, one edited run comment holds the ordinary record of a
pass: triage notes, implement/review/merge outcomes, failures, questions, stops
and in-pass holds. Keep the current action and next state visible, collapsing
supporting material by phase. Its comment ID survives stops, hand-backs and
resumes; a new pass after terminal failure gets a new comment. Before any pass
exists, retain at most one reusable notice for an actionable pre-claim hold,
cleared in place when resolved. Retain the parent-close occasion and historical
comments. Separate evidence follows the section above; reviews, delivery
records and fix discussion stay on the pull request.

A question names its recipient and exact existing answer path in the run.
Owner requests require an explicit established staffed handoff
carrying the run permalink, including question edits with unchanged labels.
An edited mention is supplementary, never proof of delivery. For an outside
reporter without an established route, deliver one fresh one-line pointer to
the run per distinct request, addressed to the verified human issue author and
deduplicated by pass, action and recipient, without mention-history tracking.
The reporter's fresh reply remains the trigger; consolidation changes no
answer, readiness or continuation authority. Both delivery routes require live
verification before rollout; without a staffed route the deployment stays legacy.

Agents return the factory run result for its publisher; they never post or edit
its run comment.

### Legacy path

Older hosts, incompatible consumers and deployments missing a rollout gate keep
the existing separate contract/triage-result, ordinary result and hold posts.
The factory edits its run comment and posts a fresh one-line action comment
linking it when a person must act: a grill, owner or reporter stop, a failure
or a reached gate. The parent-close notice remains.
The factory posts no comment of its own on a pull request on either path.
