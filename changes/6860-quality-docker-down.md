In detail:

- **The Quality workflow and a Docker daemon down on the runner (#6860):** the `xc7` and `compare` jobs check that
  Docker answers (`docker info`) before their work and fail at once with a clear error; a build that fails because
  Docker's daemon cannot be reached stops the comparison (`runBuilds`'s `halt`, `dockerDown`): it and the builds not
  started are left for the next run, the `pending` mark kept, and `compare-ise.mjs` fails with that error instead of the
  guard's list of designs. On 2026-11-22 a part spent 16 hours on the Silinx toolchain's builds, every ISE build failing,
  and dropped the mark. Tests: quality-cache.
