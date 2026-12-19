In detail:

- **docs/PROJECT.md follows the code (#8962, from the conformance audit #8926):** a device's default folder is its
  board's id for the first one placed on a bench that held none (`basys2`, `basys2_2` only when the root holds a `basys2`
  folder), the next ones a bench's devices' (`fpga`, `fpga2`), where it said a second Basys2 was `basys2_2`; a device
  taken off moves and deletes no file but takes its sources out of the project's list (asked first, one Undo), where it
  said it changed "nothing else"; New Project with no start chosen is Single device, the MCP's `new_project` one FPGA's
  project on the default device's chip, where it said an empty bench; `program_board`'s argument is `device` and its
  refusal starts `device: which device to program`; the sentence on #7925's A2, done, is gone. The PIC24 refusal's text
  was made right by #8952.
