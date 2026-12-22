In detail:

- Research: exact resynthesis of large windows (#8180, the research line #6091): `scripts/exact-resynth.mjs` takes
  windows of up to 6 LUTs and 10 inputs (`--largest`), uses the patterns that never occur as don't-cares (`--dc`),
  lowers a window's LUTs as far as it can (`--fewest`) and proves the result equal by SAT. Deep netlists no longer
  overflow it and its time limit covers the whole search.
