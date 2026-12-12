In detail:

- **The usability test of the Portuguese console lines no longer loses its Undo (#8087):** `test/usability/project-lifecycle.test.js`'s #5254 test removed the new schematic while New Source's command was still recording (the file already in the tree, its end still running). The Remove then joined New Source's Undo step, and Undo wrote "Anular: Adicionar Fonte." instead of "Anular: Remover.", so the test timed out. New Source's step of the usability tests (`test/usability/lib/project-actions.js`) now waits for its command to end too.
