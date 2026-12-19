In short:

- **SSim's warnings in the console:** the waves' recording limit and Previous / Next Transition's refusals are console
  warnings, no longer only a message in SSim's status line.

In detail:

- **SSim's messages in the console (#8941):** "Waveform recording limit reached" (`web/js/isim-run.js`, said once a
  simulation, at its time) and Previous / Next Transition's "select a signal" and "no later / earlier transition"
  (`web/js/isim-status.js`) are `WARNING` lines of the console, translated, the status line's message left as it was.
