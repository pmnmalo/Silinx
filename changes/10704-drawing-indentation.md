In short:

- **Git and a renamed file:** renaming or moving the HDL file of a Petri net or a circuit changes one line of the
  drawing, no longer every line of it in git.

In detail:

- **A drawing keeps its indentation when a command rewrites it (#10704):** a command that changes only a drawing's link to
  its HDL file (a rename, a folder's rename, Move to Library, Duplicate) wrote a Petri net and a circuit indented by 1, their
  editors by 2: git showed every line changed. The indentation is now each editor's, in the kinds' one table
  (`core/drawing-kinds.js`), Rename Module's too.
