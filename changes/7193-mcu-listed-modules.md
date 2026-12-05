In short:
- A microcontroller on the bench lists the drawn modules it uses (its Properties' Modules, as an FPGA does): its build makes each one's code for its own pins, so one state diagram runs on an FPGA and on an Arduino at once.

In detail:
- A microcontroller node's Modules (its setting, its edit, its Properties field, the MCP's edit_circuit set); the Arduino's build makes the listed drawings' code for its pins in its build folder beside its sketch, nothing written beside the drawing (core/listed-code.js, #7193; the other boards' builds: #7388).
