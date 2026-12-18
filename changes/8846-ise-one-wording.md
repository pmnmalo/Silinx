In detail:

- **The interface names' check on main again (#8846):** `test/mcp-import-detect.test.js`'s titles say "a Xilinx ISE
  project", not "a Xilinx ISE one", which `test/interface-ids.test.js` took for the retired interface's name.
