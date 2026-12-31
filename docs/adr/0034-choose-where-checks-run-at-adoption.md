# Choose where checks run at adoption

Choose one [check location](../usage/adopt-repo-canon.md#choose-a-check-location)
per project repository using Repo Standards 13. A private repository must
be able to deliver when hosted Actions are unavailable. A workflow variable
still depends on Actions and cannot choose which workflows install.

Trust the runner named in the pinned selection. Someone with permission
to post statuses could otherwise certify their own work. An Actions token
also cannot reliably read repository variables. At the self-reported
location the author and reviewer can share an account, so leave contract
readiness with the owner even though a separate run repeats the checks.
