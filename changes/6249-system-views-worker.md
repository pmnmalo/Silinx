In detail:

- **The System Emulator's and Simulate System's worker (#6249):** Run, Step or Power cycle clicked while the System
  compiled started another compile and another worker, the first never closed; a tab closed while it compiled left its
  worker running. The emulator's view now waits for the compile in flight, as Simulate System's did, and both close a
  worker made for a view closed meanwhile. `test/ui/system-emu-worker.test.js`: the page's System workers counted.
