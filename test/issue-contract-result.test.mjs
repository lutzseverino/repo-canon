import assert from "node:assert/strict";
import test from "node:test";
import { contractWorld } from "./helpers/contract-world.mjs";
import { issueContractFacts as issueContractResult } from "./helpers/contract-facts.mjs";
import { completeAgentBrief, ticketBody } from "./helpers/issue-contracts.mjs";

const stateOf = (world) =>
  issueContractResult(
    world.comments.map((comment) => ({
      ...comment,
      author: { login: comment.author },
    })),
  ).state;

async function grant(world) {
  world.unlabel("state:ready", "maintainer");
  await world.deliver();
  world.wait();
  world.label("state:ready", "maintainer");
  assert.deepEqual(await world.deliver(), [0]);
  assert.equal(stateOf(world).grant.status, "current");
}

async function briefed(world, text = completeAgentBrief, author = "triager") {
  const comment = world.comment(text, author);
  await world.deliver();
  world.wait();
  return comment;
}

const silenced = async (t, run) => {
  t.mock.method(console, "log", () => {});
  await run();
};

function redactEdit(world, source, index = 1) {
  const edit = source.edits[index];
  edit.deletedAt = new Date(world.now()).toISOString();
  edit.diff = null;
}

test("a redacted older comment leaves the selected Brief approved until it is edited", (t) =>
  silenced(t, async () => {
    const world = contractWorld();
    const discussion = world.comment("Discussion.", "reporter");
    const brief = await briefed(world);
    const { revision } = stateOf(world);
    await grant(world);

    world.editComment(discussion, "First update.", "reporter");
    world.editComment(discussion, "Second update.", "reporter");
    redactEdit(world, discussion);
    assert.deepEqual(await world.deliver(), [0, 0]);
    assert.equal(stateOf(world).status, "approved");
    assert.equal(stateOf(world).revision, revision);
    assert.ok(world.issue.labels.includes("state:ready"));

    world.editComment(brief, `${completeAgentBrief} and paging`, "triager");
    assert.deepEqual(await world.deliver(), [0]);
    assert.equal(stateOf(world).grant.status, "stale");
    assert.notEqual(stateOf(world).revision, revision);
    assert.ok(world.issue.labels.includes("state:ready"));
  }));

for (const source of ["newer comment", "issue body"]) {
  test(`a redacted ${source} invalidates approval and the current Brief can be reviewed again`, (t) =>
    silenced(t, async () => {
      const world = contractWorld();
      const brief = await briefed(world);
      const discussion =
        source === "newer comment"
          ? world.comment("Discussion.", "reporter")
          : null;
      await world.deliver();
      world.wait();
      const { revision } = stateOf(world);
      await grant(world);

      for (const text of ["First update.", "Second update."]) {
        if (discussion) world.editComment(discussion, text, "reporter");
        else world.editBody(text, "reporter");
      }
      redactEdit(world, discussion ?? world.issue);
      await world.deliver();
      const invalidated = stateOf(world);
      assert.equal(invalidated.grant.status, "stale");
      assert.equal(invalidated.revision, revision);
      assert.match(invalidated.sourceInvalidation, /^source-change:/);
      assert.ok(world.issue.labels.includes("state:ready"));

      world.wait();
      await grant(world);
      world.comment("Follow-up discussion.", "reporter");
      assert.deepEqual(await world.deliver(), [0]);
      assert.equal(stateOf(world).status, "approved");
      assert.equal(stateOf(world).revision, revision);
      assert.ok(world.issue.labels.includes("state:ready"));

      world.editComment(brief, `${completeAgentBrief} and paging`, "triager");
      assert.deepEqual(await world.deliver(), [0]);
      assert.equal(stateOf(world).grant.status, "stale");
      assert.notEqual(stateOf(world).revision, revision);
      assert.ok(world.issue.labels.includes("state:ready"));
    }));
}

for (const [redactedSource, laterTransition] of [
  ["body", "intermediate direct body"],
  ["body", "intermediate Brief"],
  ["newer comment", "intermediate Brief"],
  ["newer comment", "second redacted edit"],
]) {
  test(`after re-approval with a redacted ${redactedSource}, approval is invalidated by ${laterTransition}`, (t) =>
    silenced(t, async () => {
      const world = contractWorld();
      await briefed(world);
      const discussion = world.comment("Discussion.", "reporter");
      const laterDiscussion = world.comment("Other discussion.", "reporter");
      await world.deliver();
      world.wait();
      const { revision } = stateOf(world);
      await grant(world);

      if (redactedSource === "body") {
        const intake = world.issue.body;
        world.editBody("First body update.", "reporter");
        world.editBody(intake, "reporter");
        redactEdit(world, world.issue);
      } else {
        world.editComment(discussion, "First update.", "reporter");
        world.editComment(discussion, "Discussion.", "reporter");
        redactEdit(world, discussion);
      }
      await world.deliver();
      const { sourceInvalidation } = stateOf(world);
      assert.ok(world.issue.labels.includes("state:ready"));
      assert.match(sourceInvalidation, /^source-change:/);
      world.wait();
      await grant(world);
      world.wait();

      if (laterTransition === "intermediate direct body") {
        const intake = world.issue.body;
        world.editBody(ticketBody, "reporter");
        world.editBody(intake, "reporter");
      } else if (laterTransition === "intermediate Brief") {
        world.editComment(laterDiscussion, completeAgentBrief, "reporter");
        world.editComment(laterDiscussion, "Other discussion.", "reporter");
      } else {
        world.editComment(discussion, "Another update.", "reporter");
        world.editComment(discussion, "Discussion.", "reporter");
        redactEdit(world, discussion);
      }
      await world.deliver();
      const invalidated = stateOf(world);
      assert.equal(invalidated.grant.status, "stale");
      assert.equal(invalidated.revision, revision);
      assert.match(invalidated.sourceInvalidation, /^source-change:/);
      assert.notEqual(invalidated.sourceInvalidation, sourceInvalidation);
      assert.ok(world.issue.labels.includes("state:ready"));
    }));
}

test("redacting an already evaluated edit leaves an unchanged Brief approved", (t) =>
  silenced(t, async () => {
    const world = contractWorld();
    await briefed(world);
    const discussion = world.comment("Discussion.", "reporter");
    world.editComment(discussion, "First update.", "reporter");
    world.editComment(discussion, "Second update.", "reporter");
    await world.deliver();
    world.wait();
    const { revision } = stateOf(world);
    await grant(world);
    world.wait();

    redactEdit(world, discussion);
    world.comment("Follow-up discussion.", "reporter");
    assert.deepEqual(await world.deliver(), [0]);
    assert.equal(stateOf(world).status, "approved");
    assert.equal(stateOf(world).revision, revision);
    assert.ok(world.issue.labels.includes("state:ready"));
  }));

test("a redacted current edit stops evaluation before publishing or changing labels", (t) =>
  silenced(t, async () => {
    const world = contractWorld();
    await briefed(world);
    await grant(world);
    const labels = [...world.issue.labels];
    const result = stateOf(world);

    world.editBody("Current body update.", "reporter");
    redactEdit(world, world.issue, 0);
    await assert.rejects(world.deliver(), /Source edit history is incomplete/);
    assert.deepEqual(world.issue.labels, labels);
    assert.deepEqual(stateOf(world), result);
  }));
