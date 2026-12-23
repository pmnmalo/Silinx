In detail:

- **Seven unit test files past 15 minutes, each split in two (#10022):** the ESP32-S3's and the ESP32-C3's examples, the
  Spartan-3E's and the Spartan-6's by nextpnr, the Nexys3's and the EDGE Spartan 6's routed designs simulated, and the
  post-place & route models of the Arty Z7-10 (vga's apart) and of the Artix-7 (a file a board). The tests are the same.
  The processor boards' examples' files that share a helper (the ESP32-S3's and C3's, the MSP430's, the Pico's) name the
  MCP tools they call themselves, so that a pull request that changes one of the tools runs them.
