In detail:

- **The System's node kinds registered once, behind the node contract (#6183, part of the architecture audit #5902):**
  `core/system-kinds.js`'s `NODE_KIND_LIST` has one kind per node kind of the System document or microcontroller
  architecture (FPGA, AVR, PIC24, RP2040, ESP32, circuit, MQTT broker, terminal, a design node that is not simulated)
  and per node of the run alone (a Zynq's PS, a board's USB serial terminal): each makes its node of the contract
  (`create`), says what pulls a pin it drives (`pull`) and how its state is saved (its inputs replayed on a new engine,
  its engine's own, or a refusal: the ESP32's MicroPython and the Zynq PS's program run in Workers of their own);
  `nodeKindOf` makes an unknown kind or board an error, never an idle terminal. `AdapterNode` (core/system-contract.js)
  puts a scheduler's adapter behind the contract and keeps its adapter API: the inputs set and the controls called (a
  terminal's typed bytes, a circuit's switch) kept and replayed after a restore, its set-up steps applied again, an
  engine's own save and restore used when it has them, its engine's resources freed by `dispose`; past a million inputs
  (a long run, the System Emulator's) they are no longer kept and its state not saved, saying why. Nothing uses the registry yet: buildSystem moves to it next.
  Tests: system-kinds (every kind and architecture registered; the errors; the FPGA's, AVR's, PIC24's, circuit's,
  terminal's and broker's nodes saved mid-run and restored on a new node, the same run after it; the refusals; the limit).
