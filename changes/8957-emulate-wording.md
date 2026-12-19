In detail:

- **No "emulate" left in what the app says (#8957):** Emulate is retired (#7785, #8051): the Pins not set dialog Try it
  shows says "Set them before you try the design on its board", a bench that cannot run says "Try it: cannot run
  <path>: …", the sharing dialogs list the owner's "simulations, Try it and runs" instead of "emulators", and a netlist
  model's line says "(simulate it in the Simulation view)" without "or emulate it on the board", which a lone FPGA's
  model cannot do yet (#8118). In Portuguese too.
