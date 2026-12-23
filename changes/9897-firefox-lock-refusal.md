In short:

- **Firefox:** the browser edition no longer shows a false error in the console, "ERROR: project '…' not found", after
  an import that failed and gave the project before it back.

In detail:

- **An operation refused under a Web Lock, in Firefox (#9897):** the browser edition's operations on a project, and its
  versions' changes, carry their error out of the lock's callback and throw it once the lock is let go: Firefox said a
  callback that fails as an uncaught error, though the page handled it.
