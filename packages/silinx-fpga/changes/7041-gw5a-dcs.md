In detail:

- **gowin_pack's DCS on the GW5A-25A (part of #7041):** a DCS's mode written as Apicula 0.32's gowin_pack writes it on the
  GW5A (`hclk.js` dcsFuses, set_dcs_fuses): its spine's table in every tile with the cell's own table, DCS<num + 6>; the four
  places where gowin_pack fails (a tile without the spine's table) refused, naming the table. nextpnr-himbaechel-gowin 0.11.825
  crashes routing a design with a DCS on the GW5A, so the checks are the 25K counter's routed design with DCS cells added:
  Apicula's `.fs` byte for byte on each place it packs, four modes, and all four together (test/fixtures/gowin-pack/
  designs-gw5a.mjs GW5A_DCS). The GW5A has no DHCEN cell, and nextpnr routes no DQCE's clock on it: both still refused by
  name. Tests: gowin-dcs-gw5a, gowin-pack-gw5a.
