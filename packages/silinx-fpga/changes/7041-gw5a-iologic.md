In detail:

- **gowin_pack's I/O logic and CLKDIV on the GW5A-25A (part of #7041):** the Tang Primer 25K's ODDR, ODDRC, IDDR, IDDRC,
  OSER4 / 8 / 10, OVIDEO, IDES4 / 8 / 10, IVIDEO and their CLKDIV, refused until now, written as Apicula 0.32's gowin_pack
  writes them (`iologic.js`): the GW5A's own defaults and modes (set_5a_out_attrs, set_5a_in_attrs: an OSER10's or a video
  serialiser's aux cell by its main cell's mode), its fast clock by the HCLK it comes from (FCLKSELn), no delay; a CLKDIV's
  divider by its bel (`hclk.js` set_5a_hclk_attrs), a CLKDIV2 with no fuses of its own. Twelve designs give Apicula's `.fs`
  byte for byte (test/fixtures/gowin-pack/designs-gw5a.mjs GW5A_IOLOGIC, apicula-0.32-gw5a-25a.json primitives), with no
  warnings. Tests: gowin-iologic-gw5a, gowin-pack-gw5a.
