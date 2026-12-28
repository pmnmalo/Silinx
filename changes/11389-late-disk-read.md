In short:

- **Live sharing:** lines that the owner and an editor type while the owner's page is saving the file are no longer lost now and
  then.

In detail:

- **Live sharing: a read of the file older than the owner's save (#11389):** when a save of the owner's ends while the file is
  read for an editor's change, the file is read again, for a text and a drawing (`core/collab-disk.js`): the older text passed for
  another program's change, took the new lines out of the shared text, and another save could then write it. The owner's page
  reads it only while no save of that file is on its way (`ownSaves`, `core/collab-files.js`): a save may write twice, its own
  text, then the shared one, and the first of the two was taken for another program's change too; also after a save whose
  second write failed.
- **Tests: the owner's saves that `test/ui/collab-undo.test.js` makes are marked as the page's own are (#11389):** the page's
  automatic save now waits for them, as for any other, and no longer runs in the middle of one, which failed the test now and then.
