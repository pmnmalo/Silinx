In short:

- **Enter on Cancel cancels:** in a dialog, Enter presses the button that has the focus; before, Enter on Cancel or No
  answered Yes.

In detail:

- **Enter in a dialog presses the focused button or link (#9295):** `dialog()` (`web/js/ui.js`) pressed the primary button
  for Enter wherever the focus was but in a text of several lines or a list of choices: Delete Device, Tab to Cancel,
  Enter deleted the device. In a text field Enter still presses the primary button. In Change Workspace Folder's folder
  browser, Enter on a folder's row goes to it, the focus then on its first folder, instead of choosing the folder listed.
