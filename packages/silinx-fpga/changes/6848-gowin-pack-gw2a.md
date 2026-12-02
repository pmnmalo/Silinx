In detail:

- **gowin_pack's port writes the GW2A-18C (#6848):** Apicula's database of the Tang Nano 20K's GW2AR-18C and the Tang Primer
  20K's GW2A-18C. The GSR's and the configuration's fuses go in the GW2A's tile types (1, 83 and 51; the GW1N's are 50, 83
  and 51), as gowin_pack.py's `gsr()` and `dualmode_pins()` put them (pack.js `configTypes`). A global clock buffer (BUFG),
  which nextpnr puts on a GW2A's clock, is passed over as gowin_pack.py passes it: it has no fuses of its own. Before, the
  port refused both. Its `.fs` is byte for byte Apicula 0.32's on a GW2A-18C counter clocked through a BUFG
  (test/fixtures/gowin-pack/count-gw2a-18c.routed.json). Tests: gowin-pack, gowin-iologic (a BUFG no longer refused).
