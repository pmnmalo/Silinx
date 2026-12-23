In detail:

- **The type of each VHDL expression, worked out once for any tool that asks (#9759, step 1):** `vhdlTypes(sources)`
  (`core/vhdl-types-of.js`) reads a design with the pass Check Syntax uses and answers for an expression at its place:
  its type, its sign, its length and its bounds (a number, or an expression where they are a generic's), and the
  declaration its operator or its function is (`numeric_std`'s, Synopsys's, the design's own); what is not known is
  answered as not known. No tool reads it yet: nothing the product does changes, and nothing is added to the page's
  start-up.
