In short:

- **Implement in… clears its earlier refusal:** a chip refused while a pin was unwired, then wired and implemented, no
  longer leaves its old error in the Errors tab.

In detail:

- **Implement in…'s refusal stayed in the Errors tab after the chip was implemented (#9277):** a chip's errors are now of a
  run of its own (`commandError`'s `run`, `web/js/console.js`), dropped when Implement is clicked again for that chip, as
  a process run again replaces its own; another chip's stay. Test: `test/ui/implement-in.test.js`.
