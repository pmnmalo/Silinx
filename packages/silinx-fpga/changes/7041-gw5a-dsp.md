In detail:

- **gowin_pack's DSPs on the GW5A-25A (part of #7041):** the Tang Primer 25K's MULT12X12, MULTALU27X18 and MULTADDALU12X12
  (and so MULT27X36, which nextpnr makes of two MULTALU27X18), refused until now, written as Apicula 0.32's gowin_pack writes
  them (`dsp-gw5a.js`: set_mult12x12_attrs, set_multalu27x18_attrs, set_multaddalu12x12_attrs): their attributes in the GW5A's
  table 5A_DSP (`attrids.js` dsp5a, transcribed from attrids.py), in the DSP's cell and its two aux cells (eight on the
  GW1N); a parameter the table has none for refused, naming it. Six designs give Apicula's `.fs` byte for byte
  (test/fixtures/gowin-pack/designs-gw5a.mjs GW5A_DSP), with no warnings. Yosys's GW5A synthesis still makes a `*` of LUTs:
  the primitives are instantiated. Tests: gowin-dsp-gw5a, gowin-dsp.
