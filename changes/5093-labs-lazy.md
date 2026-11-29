In detail:

- **Start-up without the shipped labs' texts (#5093):** `core/labs.js` loads `core/labs-shipped.js` on the first list of labs
  (an `import()` in `listLabs`), not with the page: the eager bundle 23 KiB smaller, making room for the MachXO2's and
  MachXO3's parts and boards (#6184); the budget lowered to 3,790 KiB. Tests: boot-size (the shipped labs out of the start-up),
  labs, mcp-labs; UI labs.
