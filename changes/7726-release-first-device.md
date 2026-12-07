In short:

- In a release, a Circuit project's bench offers its boards and chips in the Parts panel: its first device placed there,
  only a second refused.

In detail:

- **The Parts panel in a release (Fixes #7726):** the Circuit editor's Parts panel no longer hides every board, chip and
  instrument in a release (#5215, from before #6906): it offers what the bench may hold, a Circuit project's first board
  or chip, and hides them once the bench holds a device (a second one makes a multi-device project, the development
  build's, #5202; core/mode-parts.js partModeRefusal, as `edit_circuit` refuses it). A circuit inside a device holds none,
  as before. Tests: the UI test system-release (a release's build).
