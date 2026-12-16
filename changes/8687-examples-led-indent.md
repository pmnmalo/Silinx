In detail:

- **The examples' LED assignments indented as the HDL editor does (#8687):** the continued lines of blinky's, lock's,
  stopwatch's and traffic's LED assignments (#8481) were aligned by hand under their first value. They are now indented one
  level in, as the editor's VHDL indenter does, and are out of `test/vhdl-indent.test.js`'s list of hand-aligned exceptions.
  Only whitespace changes: the netlists are unchanged.
