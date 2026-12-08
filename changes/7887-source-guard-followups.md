In detail:

- **A followed project's misplaced sources (#7887):** following a shared project whose files its devices do not take no
  longer warns its follower to move or remove them (Open Project's warning, #7863), as they are the owner's and the
  follower cannot change them; a followed project's pins are skipped the same way (#3181) (web/js/source-guard-ui.js).
  docs/PROJECT.md says so. Test: collab-follow-gate (a hostile owner's FPGA project with a MicroPython file and an
  assembly program: no warning of them; it failed on main since #7863).
- **The tests follow #7863's guard (#7887):** add-constraints adds its PCF to an iCE40 project and its XDC to a Basys3's,
  and asserts an XDC in an iCE40's folder said as the project opens and its Add to Project refused, their exact lines;
  c-sim writes its C to its device's folder, not to the root's `src/` (the bench's, which takes no C).
