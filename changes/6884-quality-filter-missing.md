In detail:

- **A --filter comparison with ISE keeps the other designs' builds still to measure (#6884):** compare-ise.mjs merged a
  `--filter` run into the earlier results without their `missing` list and their goals carried (#6514), so
  docs/QUALITY.md lost its *Partial* line and its *Not measured yet* section while 135 builds were still to make. The
  merge (`mergeFiltered`, `test/designs-corpus/compare-lib.mjs`) keeps the other designs' builds left and the goals
  carried. Test: quality-page.
