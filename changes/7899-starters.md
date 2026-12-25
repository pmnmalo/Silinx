In detail:

- **The processor boards' starters in one table (#7899):** a board's starter program was chosen by a chain of tests on its
  architecture and its build. It is looked up by the board's kind in one table (`core/processor-starters.js`), and a test
  checks that every kind has its own. Every board starts with the same program as before.
