In short:
- A drawing's signal renamed renames it in a GateMate board's CCF and a Quartus project's QSF constraints too.

In detail:
- A drawing's signal renamed everywhere (#7644) renames its port in GateMate's CCF (Net, Pin_in, Pin_out, Pin_inout) and Quartus's QSF (-to) constraints too, which it left as they were (#7695, #7696, #7694).
