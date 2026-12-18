In detail:

- **A .xise with a silinx.json of settings is an ISE project again (#8849):** since #8837 a silinx.json beside a .xise
  made a Silinx project, whatever it held; now one that describes its own files (a `files` list) is a Silinx project,
  its .xise imported only if it lists it, and one of Silinx's settings only goes with the ISE project, its settings
  merged (as before #8837, and when the MCP's `format` is xilinx too); ISE's own outputs (.ngc, _xmsgs/, reports…) are
  never imported, a Silinx project's import leaving out ISE's alone (`core/project-software.js` ISE_ONLY_OUTPUT), in
  the dialog, the MCP's `import_project`, the local server and the browser edition alike.
