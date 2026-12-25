In detail:

- **`core/circuit-boards.js` split (#10534):** the processor boards' parts of a circuit are in a module of their own,
  `core/circuit-boards-mcu.js`, and what every board's part is made with in `core/circuit-boards-grid.js`; nothing changes for
  users.
