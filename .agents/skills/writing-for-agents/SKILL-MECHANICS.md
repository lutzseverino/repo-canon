# Skill mechanics

The skill-specific branch of [`writing-for-agents`](SKILL.md): what changes when the document is a skill (frontmatter, the invocation choice, and router skills). Everything else about writing it is the universal reference in `SKILL.md`.

## Invocation

Choose which requests should reach the skill.

- **By command only.** Set `disable-model-invocation: true` and `policy.allow_implicit_invocation: false` in `agents/openai.yaml`. The harness can hide the skill from the model. A name in a sentence, brief or router instruction cannot reliably load it. Use the harness command.
- **By command or name.** Keep discovery enabled in both formats. Start the description with “Use only when the request names <skill-name>.” Describe the work briefly. A matching task alone should leave the skill idle.
- **By task.** Keep discovery enabled and describe the requests that should trigger the skill even when nobody names it.

For discovery, omit `disable-model-invocation` or set it to `false`, and set `policy.allow_implicit_invocation: true`. Test the command, an ordinary request naming the skill, and a nearby request that should leave it idle.

## Splitting by invocation

Give a method its own entry when people need to reach it independently. Each discoverable description costs context. Link a shared reference directly when several skills only need the same instructions.

## Router skills

A router can give people one command to remember. Describe how it selects a method and how to load it. For a command-only destination, give the explicit command or link the required instructions directly.
