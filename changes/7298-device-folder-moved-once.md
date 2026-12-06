In detail:
- A single device's project with a file outside its device's folder (src/b.vhd beside a new project's empty xc3s250e/src/) is moved into it once as it opens: the move onto the empty folder failed before, and the project was moved again, a version kept, each time it opened (#7298).
- A damaged versions index repaired by a version saved on its own (as the project opened, before a risky command, as it was quiet) is said by the next Versions list or Save Version, the History's and the MCP's `versions`, once (#7298).
