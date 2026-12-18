In detail:

- **Trusted Types, the other drawings' editors and views (#7168, phase 2b):** the ASM chart, state diagram, Petri net,
  truth table, register map, circuit, part, FPGA view, pin planner and board drawing editors' HTML sinks go through the
  pages' Trusted Types policy (`trustedHtml(…)`), an element emptied by `replaceChildren()`; the ASM chart's drawing
  built by named functions (its blocks, edges and boxes), so that each reviewed argument is the call of the code that
  escapes it; the same DOM.
