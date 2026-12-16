In detail:

- **The MCP's set_top and unset_top write the bench as every write does (#8723):** through the projects' own write (its
  lock, a project of a newer Silinx version refused, the atomic write, the guard against a swapped link), no longer
  `fs.writeFile`.
