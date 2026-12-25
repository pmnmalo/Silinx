In detail:

- **Verilog's attributes read in time linear with their length (#10561):** a long attribute instance, `(* … *)`, was read by
  a regular expression whose time grew with the square of its length; it is one pass now, its names and values the same.
