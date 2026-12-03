In short:

- The Silinx toolchain's messages no longer tell you to "use an ISE mode" for a device or a feature it does not support
  yet: they say what is not supported.

In detail:

- **No "ISE mode" advised (#7036, #6940):** the device's status (server/open-flow.js openStatus: no bit database, no
  shipped description, a family not supported; the Spartan-6's in the toolchain's package), a step the Silinx toolchain
  has not (the server's and the browser edition's), a failed run and a feature it does not support yet (the package's
  ISE_HINT) said to implement the design in an ISE mode, which is no more since #6940; they say what is not supported.
  The power report's estimate says to measure the board. Translations: the status's four patterns; "Needs Xilinx ISE…",
  no process's title any more, gone. Tests: open-toolchain, open-steps, s6-devices, web-open-flow-browser, power,
  flow-ide, examples-gowin-1k, nextpnr-engine, UI open-toolchain.
- **run_process's description (#7036):** it still offered "toolchain ise (Xilinx ISE, when configured)", which its schema
  no longer takes since #6940; it says the Silinx toolchain by default, XST none. Tests: mcp-toolchain (no tool offers
  ISE as a toolchain).
