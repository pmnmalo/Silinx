In detail:

- **The UI tests of Design Properties' board (#6824):** since Project Properties holds the Project Mode (#6808), the
  board is Design Properties' first field; the undo and board-top UI tests still chose it as the third select (after
  the Project Mode and its Node Kept), picked the wrong field, and the undo test waited for Update Constraints in vain.
  They choose the first select now. Tests: UI undo, board-top.
