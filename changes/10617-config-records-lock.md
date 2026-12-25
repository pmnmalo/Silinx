In detail:

- **The records of the configuration folder kept whole when Silinx and its MCP server run together (#10617):** the projects
  trusted, their last back-ups and the boards' serial numbers are read, changed and written under a lock across processes,
  as a project is; two changes at the same moment could lose one. One module for the three, `server/config-records.js`.
