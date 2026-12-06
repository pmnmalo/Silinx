In short:
- Undoing a folder's rename (Rename Folder, a device's folder renamed with its board) leaves no empty folders behind.

In detail:
- The project's Undo / Redo of a folder's rename removes the folder it leaves empty (#7411): an Undo the folder's new path (e.g. nexys2/ and its empty src/, sim/, constraints/ after undoing basys2/ → nexys2/), a Redo its old one; a folder that holds a file of another command since is kept. Only the folder renamed: the folders a command makes otherwise stay (a new project's empty device folders, #7200).
