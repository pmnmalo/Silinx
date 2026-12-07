In short:

- A drawing's signal renamed in its Properties is renamed in a GateMate board's CCF and an Intel board's QSF constraints too.

In detail:

- **A signal's rename renames it in every constraints format (#7694, #7695, #7696):** core/rename-signal-project.js knew
  UCF, XDC, SDC, PCF, LPF and CST, not CCF (NET / Pin_in / Pin_out / Pin_inout "x") nor QSF (-to x, quoted or not):
  their files were neither changed nor kept in the version taken before. test/port-rename-hdl.test.js has both formats;
  test/constraints-ext-lists.test.js (#6052) passes again.
