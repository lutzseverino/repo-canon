# Keep working rules in skills

The owner chose this on 2026-12-31. It replaces the 2026-10-31 decision that
rules don't become skills. Four rule files, about 16,000 words, had to be read
before any work, and most of them covered some other job. They also repeated
what skills, scripts and checks already said.

| What it says                       | Where it lives                                           |
| ---------------------------------- | -------------------------------------------------------- |
| How to do a job                    | The skill for that job. Shared parts have one.           |
| What must never happen             | A check, whose failure message says what to fix.         |
| How a repository is set up         | Adoption guidance, read during adoption.                 |
| What an agent asks the owner first | [`front-door`](../../.agents/skills/front-door/SKILL.md) |
| What a file must look like         | Installed rules, found by path when changing it          |

[ADR 0016](0016-keep-requirements-in-installed-rules.md) kept requirements out
of skills because a skill is read only when invoked. That is now the point: an
agent reads what its job needs. A requirement that must hold whatever an agent
reads belongs in a check.

## Consequences

- `comments` and `planning` are no longer declarations.
  `github-repository-configuration` and `factory-workflow` keep their setup,
  checks and guidance, and install no rules.
- The `comment` skill owns how agents post, ask and stop.
- Work that changes no file needs no rules lookup.
- An update removes the four installed files. Text of an adopter's own that
  links to them needs changing.
