In detail:

- **A project opened right after an Undo (#7677):** the Undo's reload of the project left, under way as the other project
  opened, set it back over the new one when it finished (its bench never shown, the old project's rows back). Opening a
  project now waits for the reloads of the one it leaves (web/js/project.js openProjectNow), and a reload whose project
  is no longer the open one changes nothing. Tests: the UI test open-after-undo (new: the reload's read answered late, as
  on a slow machine; it fails on the old code).
