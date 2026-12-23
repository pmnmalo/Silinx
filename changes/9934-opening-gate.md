In short:

- **A command given while another project opens no longer acts on the wrong project:** Remove could delete, and Add Source
  replace without asking, the new project's file of the same name.

In detail:

- **The page's commands wait while a project opens (#9934):** the new project was the open one before its files were read, the
  Design pane still the project before's: Remove and Delete File on one of its rows deleted the new project's file of that
  name, and Add Source replaced one without asking. The menus', the toolbar's, the palette's, the panes' menus, keys, tags
  and drops now go through one gate (`web/js/project-gate.js`): done once the project is read, or not done, and said, when
  chosen in the project before. The panes are emptied as the new project takes its place; an opening that fails then is
  said and leaves no project open, the Start page shown. A device placed on the bench just before another project is opened is
  waited for, in its own project; so are the sources and the top of one placed again, and the project's settings still
  being saved.
