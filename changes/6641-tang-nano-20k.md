In short:

- A new board: the Sipeed Tang Nano 20K, a Gowin GW2AR-18C. New Project lists it, the Silinx toolchain builds for it (its
  `.fs` byte for byte what Apicula's own gowin_pack writes), the Board Emulator draws it, and the Circuit editor places it.

In detail:

- **The Tang Nano 20K (#6641):** a GW2AR-LV18QN88C8/I7 (the part `gw2ar-18c`, its package `qn88`, its speed `-8`: 20736
  LUT4s, 15552 flip-flops, 46 block SRAMs, 48 multipliers, 66 user I/O, as Gowin's DS226 and nextpnr's chip database count
  them), placed and routed by nextpnr-himbaechel-gowin on Apicula's GW2A-18C database. Its pins come from Sipeed's own
  constraint files (sipeed/TangNano-20K-example) and its pinout diagram (the headers J5 and J6; LiteX's platform has two
  pairs of pins the other way round). Every bank is at 3.3 V. Its own resources: the 27 MHz clock (pin 4), LED0 and LED1
  (`led_n`, active low), the BL616's UART (`rx` 70, `tx` 69) and the WS2812's data line (`rgb_led`, 79). Its headers hold
  34 of the FPGA's pins, 6 of them the LEDs' lines, and the examples need 32. So their display is on J6, with its anodes
  (active low, as the LEDs) on the lines of LED2…LED5, which light with their digits. Their LEDs and switches are on J5
  (SW7 on J6), BTN0 and BTN1 are S1 and S2 (active high), and BTN2 and BTN3 are on J6. None of these is verified on a board.
  Every example but vga (its HDMI is not a VGA) and micro80 runs on it (`GOWIN_TARGETS`, with an `examples` list).
  micro80 does not: nextpnr reports hold violations on its ROM's block SRAM addresses (#6847). Its CST is made from the
  board. Programming it (openFPGALoader -b tangnano20k, its BL616) is not verified, and the browser's WebUSB is not offered
  for it.
- **Its drawing:** the Board Emulator draws it after its maker's rendering (`web/js/emulator-tangnano20k.js`): a black
  PCB with its parts where they are and its silkscreen's names. S1, S2, LED0 and LED1 are emulated. J5's breadboard holds
  LD0..LD7 and SW0..SW6 over their pins, and J6's holds SW7, BTN2, BTN3 and the four-digit display. In the Circuit editor
  it is a board part (`fpga-tangnano20k`), its pins J5's and J6's, with its 5V, 3V3 and GND powering the breadboard. Its
  Part info is in English and Portuguese.
- **MCP:** `list_devices` lists it, `new_project` makes a project on it, and `set_design_properties` writes its CST.
- Tests: tangnano20k (the board data, its CST, a project placed and routed on it), examples-gowin-20k (ten examples, their
  routed designs and `.fs` against Apicula 0.32's, no warnings), mcp-tangnano20k, emulate-boards, circuit-boards, UI
  tangnano20k (New Project, the Board Emulator in English and Portuguese, the Circuit editor), UI emu-boards.
