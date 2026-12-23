In short:

- **Git commands:** they no longer stay disabled after the project's git status could not be read once.

In detail:

- **The git status read again after a failure (#9863):** a request for the project's git status that failed left the Git
  commands disabled until a file was saved or the project reopened, with nothing said. It is made again by itself; a
  failure that lasts is an ERROR in the console, said once and dropped from the Errors tab when the status is read
  or the project closed. A project followed, which has no Git here, is not asked for it.
