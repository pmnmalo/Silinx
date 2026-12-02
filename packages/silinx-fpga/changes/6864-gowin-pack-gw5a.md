In detail:

- **gowin_pack's port writes the GW5A-25A, the Tang Primer 25K's FPGA (#6864, #6642):** ported from Apicula 0.32's gowin_pack.py,
  bslib.py, wirenames.py and chipdb.py (src/fpga/gowin/gw5a.js, pack.js, place.js, bsram-dsp.js):
  - Its clock pips' fuses are set in every cell that has them, with each spine's enable; this uses its clock wires' numbers
    (`clknames_5a25a`). The gates of the inter-HCLK wires are set too.
  - The GSR and the configuration go in its tile types (49, 83 and 51), with its F1/F3 functions and the dual-mode pins' flags.
    gowinPack takes gowin_pack's options (`{ sspi, cpu, … }`); the SSPI pins are always GPIO, as gowin_pack forces it.
  - I/O: LVCMOS33 and a medium pull strength by default, fuses in another cell, an input that feeds a clock through an HCLK
    (and its paired pin), and the unused pins' pulls and drive.
  - The frames are the map's columns, the footer has its extra command, and the block SRAMs' initial values are written per
    run of blocks after the grid.
  - The flow: `GOWIN_DEVICES`'s `gw5a-25a/mg121-1` (GW5A-LV25MG121NC1/I0, nextpnr's `--vopt sspi_as_gpio`, gowin_pack's SSPI
    and CPU pins as GPIO, as Apicula's Primer 25K builds); its synthesis is `synth_gowin -family gw5a -nolutram`
    (scriptSynthesis's script gets the device).
  - Its other primitives are refused, not written as the GW1N's: the I/O logic, the clock dividers and selectors, the
    oscillator, the PLLs, the DSPs and the distributed RAM.
  - Byte for byte Apicula 0.32's `.fs` on a counter and on twelve initialised ROMs
    (test/fixtures/gowin-pack/*-gw5a-25a.routed.json.gz), and on eleven of the twelve examples (checked offline; micro80 stops
    in nextpnr's hold check on this device).
  - Tests: gowin-pack-gw5a, gowin.
