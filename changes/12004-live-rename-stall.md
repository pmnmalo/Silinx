In short:

- **A project edited live no longer stops** when its owner renames or deletes a drawing at the moment an editor renames another file.

In detail:

- **Live sharing stopped for good, with nothing said (#12004):** the owner's page made an editor's rename once the drawings' writes ended, and one of these,
  its drawing just renamed or deleted by the owner, waited for that rename. It no longer waits.
