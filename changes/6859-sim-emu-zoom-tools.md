In detail:

- The Board Emulator's UI test (sim-emu) of the power switch on the Basys2 and the Nexys2 lists only the Run, Step and
  Power cycle buttons it expects disabled without power, not the toolbar's zoom tools (#6816), which stay at hand
  without power, as it now asserts (#6859).
