In short:
- Renaming a drawing's signal keeps a version of the project before it changes the HDL files, with no warning.

In detail:
- The server's versions route takes the page's before-rename reason (Rename Signal in HDL, #7644), which it refused: no version was kept before a signal's rename and a WARNING said so; a test checks the route takes every reason the page asks for (#7691).
- UI test fsm-layout: the reset renamed when its field is left, undone by the Edit menu's Undo Rename Signal, the rename a command of the project's since #7644 (#7691).
