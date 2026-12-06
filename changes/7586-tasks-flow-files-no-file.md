In short:
- The Tasks interface's Files tree no longer ends its rows with their file: hover a row to see it, as in the Design pane.

In detail:
- The Tasks interface's flow-files tree (web/js/tasks-flow-files.js) names no file on its rows (#7586, the maintainer's, after #7576): the top module's row its file in its tip (was `top (top.vhd)`), a file's row its name, its path its tip (was its path after its name).
