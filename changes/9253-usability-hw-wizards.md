In detail:

- **Usability: the wizards of a device's own blocks, the logic analyzer's settings (#9253, area E):**
  - `test/usability/hw-wizards.test.js`: a Basys2 design completed by the Clocking Wizard's and Block Memory's modules,
    simulated and implemented to its bitstream; a Basys 3 design completed by the XADC Wizard's and a register map's on
    I²C, simulated (a register written over I²C, the die's temperature read), synthesized, and refused at Place & Route,
    where the Silinx toolchain has no XADC; the logic analyzer's settings and its trigger, saved.
  - Every step checks the project's state, the Errors and Warnings tabs and the console's lines, in English and in
    Portuguese, Run All's last time too (#9338): the same on every computer.
