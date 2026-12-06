In short:
- A project's bench file is at its root now (bench.circ.json); an older project's moves there when it opens.

In detail:
- The bench at the project's root, format 4 (#7426, phase A of the two scopes): bench.circ.json, read at bench/bench.circ.json till the project opens, then moved, its version kept once; a single device's root src/, sim/, constraints/ moved into its folder for a project stored before format 4 only (a root src/ of format 4 the bench's); an example's copy has its bench at the root; Change Mode keeps the bench and lib/ at the root; the bench node no folder of its own.
