In short:

- **Try it on a truth table or a Boolean algebra:** its editor's toolbar has Try it: set the inputs, see the outputs and
  the row of the table they come from.

In detail:

- **A truth table's and a Boolean algebra's Try it in their own editor (#9243):** the green Try it panel below the table,
  as every editor's: a button per input, the outputs by the table's own model (the one its virtual chip runs: a don't
  care the value its expression gives, named under Don't cares), the row they come from, marked in the table. The table
  is edited meanwhile, the outputs following; Reset, ⇆, ✕ and Esc as elsewhere; a follower of a shared project sees the
  owner's. Before, a table was tried only on its schematic (`web/js/tt-try.js`, `core/table-try.js`).
