In detail:

- **The read/write analysis moved to `bound-walk.js` (#8665 part 3a):** `readsOf`, `collectRW`, `writesOfL` and
  `triggersOfReads` moved from `elaborate.js`, which re-exports them; no change in behaviour. It makes room in
  `elaborate.js` for part 3's elaboration of Accellera's UVM library. Tests: bound-walk.
