// The pre-v5 readiness command still ships this complete runtime. Load its
// deployed bundle as an external program, including its vendored dependencies.
const entry = new URL(
  "../../.agents/skills/triage/runtime/vendor/repo-canon/validate-issue-contract.mjs",
  import.meta.url,
);

export const legacyContractRuntime = await import(entry.href);
