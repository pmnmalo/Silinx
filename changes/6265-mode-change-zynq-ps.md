In short:

- **Change Mode keeps a Zybo's or an Arty Z7's PS program:** going to System moves it into the board's node folder, and
  going back to Board moves it back to ps/.

In detail:

- **A Zynq board's PS program through Change Mode (#6265):** Board → System left ps/ at the project's root, so Check System
  said "its PS's program ps/main.c is not in fpga/ps/"; System → Board dropped the node's `ps` and `psClocks` unsaid.
  `core/mode-change.js` now moves the PS program's folder with the node's files (the node's `ps` and `psClocks` in the
  System document, none left in silinx.json), moves the kept node's ps/ back to the root's going down (its clocks kept;
  a root ps/ holding other files is left alone and said), says a PS–PL register map lost (a System's only), and Board →
  Circuit says the PS program lost. Tests: mode-change (regs-zynq down, up and down again, a taken ps/, to Circuit),
  mcp-mode (a Zybo Z7 project up to System, Check System, back to Board).
