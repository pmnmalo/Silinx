In short:

- **Identify:** with several boards of one kind connected (two Basys2…), Identify makes each give a sign: its LEDs blink
  its number in binary and its display shows "b 1", "b 2"…, so you can tell which physical board is which; This One
  stores it as the device's board, and Program takes it without asking. From Program's Choose the Board, Properties'
  USB serial and the board's menu on the bench.
- **A board's serial number is this computer's:** stored in your own settings, not in the project, so a project shared
  between students works on each student's board; Forget goes back to any board of its kind. A device whose board is
  not connected but another of its kind is asks first (Use This Board, Identify…, Skip).

In detail:

- **Identify, the FPGA boards (#8232):** `server/board-identify.js` lists a device's candidate boards (the connected boards
  of its kind, numbered) and makes one signal with Silinx's identifying design (`core/identify-design.js`: made from the
  board's description in Verilog and VHDL, built once by the Silinx toolchain and kept in `~/.silinx/identify/`, loaded into
  the FPGA's SRAM by djtgcfg or openFPGALoader on its serial number); the iCE40 boards (their flash), the boards with
  neither LEDs nor a display and the programmers that cannot pick a board by its serial number are refused, said. The
  Identify the Board dialog (`web/js/board-identify-ui.js`), Choose the Board's Identify…, Use Another Board, Properties'
  Identify… and Forget, the board part's context menu's Identify…; the MCP's `program_board` `identify`, `use`, `forget`.
  The microcontrollers' signs are #8232's next phase.
- **The boards' serial numbers on this computer (#8232):** `server/board-serials.js` (`~/.silinx/board-serials.json`, by
  project and device; the browser edition's own storage) in place of the project's `usb.serial`, which is still read when
  this computer has none; `core/system-usb.js` `matchBoards` never takes another board of a device's kind when its stored
  one is missing (`its board (serial X) is not connected; another … is (…): use it, or identify it`) and gives each
  unmatched device its candidates.
