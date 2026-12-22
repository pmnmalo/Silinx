In detail:

- **Silinx HLS of two checkouts compared (#1862):** `node scripts/hls-compare.mjs <base>` runs the HLS of two folders of
  the repository on the same C and C++ sources (`--corpus`: AMD's examples too) and prints every difference: the VHDL and
  the Verilog byte for byte, the ports, the errors and warnings, the C simulation, the co-simulation, the latency, the
  report, and the names `core/`'s HLS paths export. It is the check of the HLS's move into a package of its own; no module
  has moved yet.
