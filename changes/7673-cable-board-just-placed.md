In short:
- The Cable tool no longer refuses a board placed a moment before ("is no board of the bench") on a slow machine.

In detail:
- The Cable tool on a multi-device project's bench (#7673): a board pressed while its placement's reload was still to come had no node yet in the project's System, and the tool refused it as no board; it now waits for the reloads asked, then shows the board's interfaces (circuit-cables-ui.js, the bench's `settled()`). UI test system-pico (the race set up by hand). The UI test collab-activity waits for the viewer's Design pane before clicking its project's row (#7670: the selection followed is set before a slow viewer's tree is drawn).
