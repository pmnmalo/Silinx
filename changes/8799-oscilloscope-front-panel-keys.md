In short:

- **The oscilloscope's front panel:** its keys work on the bench (each click an edit of its settings, undone by Undo)
  and during the bench's Try it too; each channel has its own scale, an on/off key and a position.

In detail:

- **An oscilloscope's keys on the bench and in the bench's Try it (#8799):** on the bench each key sets the part's
  settings (`core/circuit-scope.js` scopeKeyProps, one undoable edit, as its Properties'); while trying it, the circuit's
  or the bench's whole run, the run's view alone, at once. The bench's run records its oscilloscopes in its worker
  (`core/bench-sim-circuit.js`) and sends their samples with each state (`onState`). New settings `vdiv2`, `on1`, `on2`,
  `pos1`, `pos2`: in its Properties, edit_circuit's set, the Board Emulator's scope, try_it's steps (`OSC1.tdiv`,
  `OSC1.key`) and try_it's bench `scopes`, its measurements on the circuit's line. Its panel drawn taller: a row a channel.
