In detail:

- **A Ctrl+S pressed while a command runs is forgotten when its document has nothing left to save (#11931)**, what was typed undone before the
  command's end. Before, the document's next autosave was made as a Ctrl+S, which for a bench writes over a version another program wrote,
  once that was said.
