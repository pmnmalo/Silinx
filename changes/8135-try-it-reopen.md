In short:

- A reload of the page comes back to Try it's board, run again, as it did to the Board Emulator (#8135).

In detail:

- Try it's board is kept with the project's open documents: a reload, or the project opened again, runs Try it again on
  the same device (the project's own, a bench's device, on its model), the document in front kept in front; a device no
  longer on the bench is not reopened, and nothing is said (`web/js/try-it.js` `reopenKey`, `web/js/view-state.js`, as the
  Board Emulator's #163). Part of #8135
