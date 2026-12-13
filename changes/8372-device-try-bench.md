In short:
- A device's Try it runs on the bench's drawing, the same drawing you wire: its row's, its Processes', the toolbar's and a link's Try it open the bench and run that device there.

In detail:
- A device's Try it (`web/js/try-it.js`) opens `bench.circ.json` and runs its Try it with that device's nodes and its model alone (`web/js/circuit-try-bench.js` `tryOnBench`), a netlist model's run said, not run again, on a change; the System Emulator's view kept, behind `tryIt`'s `emu`, for its debugger and side panels until they move to the bench (#8372).
