In short:

- The Board Emulator's oscilloscope says in the console, once, that it needs the event-driven engine, and the System's
  runs say "compiling…" in the console instead of their status line.

In detail:

- **Messages in the console, not the viewer (#6256):** as docs/UI-GUIDELINES.md asks. With the compiled engine the
  Board Emulator's oscilloscope wrote its note inside its box; now its channels are disabled, with the reason as their
  tip, and the console says it once ("Board Emulator: the oscilloscope needs the event-driven engine…"). Emulate System
  and Simulate System showed "Compiling…" in their status line; the console says it now ("Emulate System:
  compiling…", "Simulate System: compiling…", translated), the status line empty until the run's time is known. UI
  tests: the scope with the compiled engine (in Portuguese too), the System's runs (the line before "… ready", no
  "Compiling…" in the page).
