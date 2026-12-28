In short:

- **Closing the tab during a command asks first:** a tab closed or reloaded while Rename Module, Move to Library or another command was
  still writing left the project half changed. The browser now asks, as it does for a file not saved.

In detail:

- **A page closed in the middle of a command (#11446):** the browser's question is asked too while a command, an Undo or a Redo has begun
  to write the project and has not ended, and while a save of the project's settings waits for the one before it.
