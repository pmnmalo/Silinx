In short:
- A new, empty state diagram or ASM chart opens with no error: "The diagram has no states" is listed only once you check it, and the Errors tab no longer jumps to the front as it opens.

In detail:
- An empty drawing's problems wait until it is drawn or checked (#7540): web/js/editor-problems.js's `empty` (the FSM editor's no states, the ASM editor's no state box), the Errors and Warnings tabs listing nothing for it as it opens, its Check State Diagram / Validate listing them as before; a drawing with states as before. The MCP's check_syntax of an empty drawing still says its HDL cannot be made, an explicit check.
