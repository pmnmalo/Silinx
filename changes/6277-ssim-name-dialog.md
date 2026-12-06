In detail:

- **SSim asks a group's and a divider's name in the app's own dialog (#6277):** New Group, Rename Group... and Rename
  Divider... (and New Divider's name) open Silinx's dialog, themed, full screen on a phone, with the keyboard's Enter
  and Escape, instead of the browser's `prompt()`; its title and label in Portuguese. Tests: UI wave (the names typed
  in the dialog, Escape keeping a divider's name, New Group's in Portuguese), i18n-unseen.
