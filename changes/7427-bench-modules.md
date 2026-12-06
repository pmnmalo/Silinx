In short:
- The bench has modules of its own: Add Source on the project's row puts a module or a test bench at the project's root, src/ and sim/.

In detail:
- The bench's own modules (#7427, phase B of the two scopes): its node a source kind of its own (HDL modules, test benches, packages, drawings; no constraints, IP nor C), placed at the root's src/ and sim/; the project's row's [Add Source] in every project; the MCP's new_source node bench; a bench module's test bench the root's sim/ (both Test Bench wizards); New Source asks its language.
