In detail:

- **The Silinx toolchain builds the Gowin GW5A-25A (#6864):** the Tang Primer 25K's FPGA (GW5A-LV25MG121NC1/I0) in the device
  database (gw5a-25a, its MG121N package, speed -1) and in the Gowin flow.
  - It is synthesized with `synth_gowin -family gw5a -nolutram`, and placed and routed by nextpnr-himbaechel-gowin with its
    SSPI pins as GPIO.
  - Silinx's gowin_pack writes its `.fs` byte for byte as Apicula's own gowin_pack does (the toolchain package's #6864).
  - Its board, the Tang Primer 25K, comes in #6642.
  - Tests: gowin, gowin-pack-gw5a.
