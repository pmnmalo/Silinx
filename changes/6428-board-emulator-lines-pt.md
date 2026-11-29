In short:

- In Portuguese, the Board Emulator's console lines are wholly in Portuguese, and so are a System run's and Check
  System's warnings.

In detail:

- **Prefixed console lines translated whole (#6428):** since #6274 the console draws its own lines in the
  interface's language, and in Portuguese the Board Emulator's notes came out half translated ("Emulador da Placa:
  the design is simulated…"). Each note has its Portuguese now (the engine's, with and without the display's
  persistence, the timing generics', the ports with no pin, the serial terminal's, the VGA monitor's, why the compiled
  engine is not used), and the line that opens it is drawn translated too. The System's run and check warnings that
  follow "Emulate System: …" (core/system-build.js, system-alone.js, system-check.js, system-circuit.js) have theirs.
  The scans read the emulator's `note(…)` and the System's `warn(…)` / `warnings.push(…)`; test/ui/emu-note.test.js
  checks the whole lines in Portuguese.
