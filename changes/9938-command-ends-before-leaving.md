In short:

- **A command always changes the project it was given in:** a question answered, or files still being written, after another
  project was asked for no longer changes that other project.

In detail:

- **A project is left once its commands have ended (#9938):** opening another project, or Close Project, waits for the
  command that still changes the open one, those chosen after it and an Undo or a Redo. Before, Remove's question answered
  once another project was open deleted that one's file of the same name. The console names the command waited for; after 30
  seconds the project stays open, and the message says the way out: reload the page. A command chosen while Import Project, or another that opens a project itself, still runs is not
  done in the project it opens, and is said.
