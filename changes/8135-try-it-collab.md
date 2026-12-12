In short:

- In a shared project, a follower follows the owner's Try it board (its switches and buttons, pause and rate), as it
  followed the Board Emulator (#8135).

In detail:

- A shared project's follower opens the owner's Try it (its document's key, `try:…`, now in a design link's view,
  `core/design-link.js`) and gets the owner's switches and buttons, running or paused and rate on it: a factor of real
  time (`f:0.01`) or a clock's rate in Hz (`core/collab-emu.js`, `web/js/collab-emu.js`, the Board Emulator's #4002); the
  follower's own click on its board is browsing alone (`web/js/collab-activity.js`). The MCP's follow_project says it
  ("Their Try it: running at 0.01 of real time, …"). Part of #8135
