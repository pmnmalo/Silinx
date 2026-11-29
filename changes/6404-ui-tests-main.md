In short:

- **New Project keeps the Preferred Language you chose:** picking a language right after an example no longer lets the
  example's own language overwrite it.

In detail:

- **New Project's Preferred Language chosen while the example's is looked up (#6404):** the example's language (#6270)
  arrived after the user's choice and replaced it (a blinky project asked in VHDL-2008 made VHDL-93); it is now applied
  only when the field is unchanged since the example was chosen. `test/ui/vhdl-standard.test.js`.
- **The UI tests brought up to date (#6404):** the lock example's Design pane without the circuit's IC rows (#6315), and
  an empty System project's one node, the bench it starts on (#6328). `test/ui/lock-example.test.js`,
  `test/ui/system-new-project.test.js`.
