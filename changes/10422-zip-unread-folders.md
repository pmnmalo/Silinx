In detail:

- **Three folders the app never reads left out of the release zip (part of #10422):** `docs/research/`, `docs/audits/` and
  `scripts/licences/` (whose texts are all in THIRD-PARTY-NOTICES.md, which stays) stay in the repository only. The zip is
  0.8 MB smaller, within its 56 MB again.
