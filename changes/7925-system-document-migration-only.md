In detail:

- **The System document read only by its migration (#7925, phase C):** a project's bench is its `bench.circ.json`
  (`core/system-doc.js` `systemFileOf` and `isSystemSource`); a `<name>.sys.json` of before is read only by the migration
  that moves it onto the bench when the project opens (#6477). The Design pane, Check Bench, Try it, Simulate Bench, Set
  as Top Module, the build plan, the MCP's `check_drawing`, `simulate`, `try_it`, `set_top` and `set_process_properties`
  read the bench alone; a tool given the old document's name after its migration reads the bench it made, and one whose
  migration was refused is refused (`'x.sys.json' is not the project's bench (bench.circ.json)`), its document shown as a
  file with the reason, nothing run from it. Set as Top Module on a `.sys.json` and the old document's Try it are gone;
  the messages of a bench as the project's top say "the bench" (`(the bench stays the project's top)`).
