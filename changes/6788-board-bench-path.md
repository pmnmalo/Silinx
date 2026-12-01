In short:
- A Board project's bench is bench/bench.circ.json, as a System project's: Add Bench makes it there, and an older project's shield/shield.circ.json is renamed when it opens.

In detail:
- A processor board's Board project's bench is bench/bench.circ.json, its node bench, as a System project's (core/processor-shield.js): Add Bench and the MCP's run_process add_bench make it there, and the Arduino, Pico and ESP32 examples have theirs moved there, their stimuli on the node bench. A project with the bench of before, shield/shield.circ.json, has it renamed when it opens on the local server, in the browser edition and through the MCP (its circuit named bench, its stimuli's node renamed, a version kept first: core/bench-migrate.js renameOldBench); the MCP reads the old path as the bench (#6788).
