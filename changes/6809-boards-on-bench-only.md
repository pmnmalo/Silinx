In short:
- Boards, shields and instruments go on a project's bench alone: a circuit inside a device, such as an FPGA design's module, no longer offers them in its Parts panel.

In detail:
- In every mode, a board, a shield or an instrument is placed on the project's bench (bench/bench.circ.json) alone (core/mode-parts.js): another circuit (breadboard-fpga's src/breadboard.circ.json, a module inside the FPGA) lists no Boards, Shields nor Instruments, a board pasted there is refused with its words in the console, and the MCP's edit_circuit refuses one added or copied, nothing written; circuit_parts says it of each. One there already (a project of before, a file written as it is) stays, its Check Circuit's warning (core/circuit-check.js, check_drawing too) (#6809).
