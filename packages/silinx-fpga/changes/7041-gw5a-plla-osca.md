In detail:

- **gowin_pack's PLLA and OSCA on the GW5A-25A (part of #7041):** the Tang Primer 25K's PLL and oscillator, refused until now,
  written as Apicula 0.32's gowin_pack writes them. The PLLA: its parameters renamed and completed with gowin_pack's defaults
  (`pll-osc.js` pllaAttrs), its charge pump and loop filter from the GW5A's own resistors and gain (pllPump), its fuses in its
  slot (extra_func's slot_idx), written after the grid with their own commands and CRC, which goes on into the block SRAMs'
  lines (`pack.js` slotLines). A PLLA without its MDIV_SEL or an ODIVn_SEL is refused, naming it: gowin_pack's defaults for
  them are not binary and it fails. The OSCA: its fuses in both of the oscillator's cells, its divider by 3 written as 0. The
  flow's SDC gives each PLLA output (VCO = FCLKIN / IDIV_SEL x FBDIV_SEL x MDIV_SEL, CLKOUTn = VCO / ODIVn_SEL) and the OSCA
  (210 MHz / FREQ_DIV) its own frequency (`gowin-clocks.js` pllaFrequencies, oscFrequency). Seven designs give Apicula's
  `.fs` byte for byte (test/fixtures/gowin-pack/designs-gw5a.mjs, apicula-0.32-gw5a-25a.json primitives: one output and
  three, a VCO under and over 1400 MHz, two PLLs, a PLL with an initialized block SRAM, the OSCA by 10, 3 and 128), with no
  warnings. Tests: gowin-pll-osc-gw5a, gowin-pack-gw5a.
