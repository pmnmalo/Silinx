In short:

- A command chosen while another one is still finishing (Remove right after New Source, say) waits for it and is undone on its own: Edit ▸ Undo no longer undoes both as the first one.

In detail:

- **A command the user starts is an Undo step of its own (#8390):** the project's history joined every command started while another was still recording into that one's step, meant for the commands one runs inside another. A Remove chosen while New Source's end still ran became part of New Source's step, and one Undo, "Undo: Add Source.", reverted both. A command chosen from a menu, a row's menu, the toolbar, the command palette, the Design pane's Delete key or a row dropped now waits for the running one to end and is a step of its own (`web/js/history.js` `run`'s `queue`, `web/js/ui.js` `runUserAction`); a menu's item in an open dialog still joins the command that opened it. Tests: `test/history.test.js`, `test/ui/undo.test.js` (both fail on the old code); the interface's rules (`docs/UI-GUIDELINES.md`).
