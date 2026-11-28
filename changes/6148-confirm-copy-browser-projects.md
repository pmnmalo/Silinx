In short:

- **Copy Browser Projects to the Folder asks first:** the browser edition's command says how many projects it copies
  and into which folder, Copy or Cancel.

In detail:

- **Copy Browser Projects to the Folder confirmed (#6148):** File ▸ Copy Browser Projects to the Folder and the Start
  page's entry ask first ("Copy the N project(s) of this browser's storage into the folder '…'? A project the folder
  already has is not replaced.", Copy / Cancel; in Portuguese too); Cancel copies none. The first run's offer, which
  asks its own question, copies as before. `test/ui/standalone.test.js` checks the question, Cancel and Copy.
