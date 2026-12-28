In short:

- **Live sharing:** lines that the owner and an editor type while the owner's page is saving the file are no longer lost now and
  then.

In detail:

- **Live sharing: a read of the file older than the owner's save (#11389):** when a save of the owner's ends while the file is
  read for an editor's change, the file is read again, for a text and a drawing (`core/collab-disk.js`): the older text passed for
  another program's change, took the new lines out of the shared text, and another save could then write it.
