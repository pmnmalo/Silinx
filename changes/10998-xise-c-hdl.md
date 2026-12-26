In detail:

- **The server's `server/xise.js` brings the C to HDL compiler (#10998).** Since the compiler loads on first use (#10589), the C
  sources of a project were not made HDL by a module that imported `server/xise.js` alone: its own test. Export Project
  (.zip)… to Xilinx ISE brought the compiler already. The check of what must load it now sees a module that hands such a function on too.
