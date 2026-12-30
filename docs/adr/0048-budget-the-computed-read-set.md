# Budget the computed read set, not files' lines

Status: accepted (2026-11-13); its wait-script size criterion and records
module are superseded by
[#1215](https://github.com/lutzseverino/repo-canon/issues/1215), whose
`workbench` script replaces both. Amended (2026-11-27) by
[ADR 0056](0056-cap-each-skill-file-and-ship-its-command-runtime.md): per-file
word ceilings, and the byte ratchet for every owned skill instead of five entry
points; the read-set ratchet stands.

Amended by [ADR 0060](0060-share-skills-across-profiles.md). Skills target adopted repositories.
A separate installation needs the skills it names. Count each skill's
Markdown together, and each rule, `AGENTS.md` and `CONTRIBUTING.md` separately.
A pull request must explain any increase over the base branch in bytes.
This replaces the line caps on
`orchestrate`'s files and the contribution guide's word budget; `AGENTS.md`
keeps its own cap (ADR 0042), and `orchestrate`'s wait script keeps its size
criterion. The orchestrating agent's records are checked by its own records
module: the plan-row schema and a byte budget over the records a pass reads.

The owner agreed on 2026-11-13 ("Agreed to all"), after measurements showed the
capped files holding their line counts while their words grew 17 % and the
text moved into other rules and the workbench records, where nothing measured
it.

## Considered options

- Tighter line caps: rejected, because they push text into longer lines and
  unmeasured files.
- A stored budget number: rejected, because every shrinking change would edit
  it; the base branch is the baseline.
