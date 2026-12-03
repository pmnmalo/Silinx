In detail:

- **The Board Emulator's status line whole in a narrow window (#7005):** at 600 px its time, shown in ns past 1 s
  (`t = 1019274980 ns · …`, 20 px wider than in us), went past the window's edge, the board's zoom beside it (#6816)
  leaving it no room; the zoom gives way now, shortened with an ellipsis, the time whole. The UI test of #918 measures
  each width with the line at its widest (in ns, past 1 s), in the same frame: it failed now and then, as the time's unit
  and digits changed from one run to the next (`web/js/emulator.js`; test: UI sim-emu).
