In detail:

- **A pull request that changes a family's flow runs the MCP tests of that flow (#9628):** a change to a module of the
  Silinx toolchain that is one family's (`open-flow-gowin.js`) selects the `test/mcp*.test.js` that run a process of the
  flow on one of the family's boards, as it selects the examples' tests of those boards. The MCP tests reach the module
  through the server, by no import, and a change of the Gowin's synthesis had broken two of them unseen.
