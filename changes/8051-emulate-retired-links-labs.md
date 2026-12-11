In short:

- **Links open Try it, not the Board Emulator:** a link's `view=try` on an HDL top module runs it on its board (its
  device's Try it), and Share Project… no longer offers Board Emulator; a link of before with `view=emulate` is refused.
  The stopwatch lab's emulator step is a Try it step.

In detail:

- **Emulate retired: its links and labs (#8051, phase 5a):** `core/design-link.js` `LINK_VIEWS` are `try` and
  `simulate`; `view=try` on the top module on a board is its device's Try it (`onBoard`, `web/js/link-open.js`), its old
  `emulate` view refused with no mapping (#7927's answer 2); Share Project…'s Open in and the MCP's `link` the same. The
  stopwatch lab ("Try it on the board", its id `stopwatch-emulator` kept) has a `try` step (answer 6). A System run with
  controls and no name of its own is named Try it's (answer 3).
