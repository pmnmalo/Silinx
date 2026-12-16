In short:

- **Undo:** a command started while another is still finishing (a Remove clicked as New Source ends) is now an Undo step of
  its own, run once the other ends, no longer folded into the other's step.

In detail:

- **A command the user starts while another records: its own Undo step (#8390):** `web/js/history.js` run's `own` (a menu's,
  the toolbar's, the command palette's, the Design pane's Delete key, `web/js/ui.js` runAction) waits for the running
  command's end; a command started inside another's code, or in a dialog it opened, joins its step as before.
