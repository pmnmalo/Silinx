In short:
- **The Board Emulator's oscilloscope keeps its settings:** a time base set while the project was being reloaded is no
  longer set back to the one before.

In detail:
- **A save of the project's description asked while the project is reloaded is kept (#7982):** the reload read the
  project, then replaced the page's with it, so a save asked while it read was set back in the page and written back by
  the next save; the reload now reads it again when a save was asked meanwhile (web/js/project.js reloadProjectNow).
