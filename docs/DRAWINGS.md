# The drawings: schematics, state diagrams, charts, tables and nets

What each drawing editor accepts, refuses, saves, checks and generates. How to use them is in the user's guide
([designing](user/en/designing.md)). The rest of the specification:

- [PROJECT.md](PROJECT.md): a drawing's place in the project, its row in the Design pane, its generated file;
- [SPECIFICATION.md](SPECIFICATION.md): Try it, the bench, a drawing on a processor;
- [CIRCUITS.md](CIRCUITS.md): the circuits;
- [UI-GUIDELINES.md](UI-GUIDELINES.md): the toolbars, the panels, the keys, the messages.

## Schematics

A schematic (`<module>.sch.json`) is a module drawn with symbols, wires, net names and I/O markers. It is the base of its
module: its HDL is made from it ([PROJECT.md](PROJECT.md)). Try it is in [SPECIFICATION.md](SPECIFICATION.md).
Toolbars, panels, keys and where messages appear are in [UI-GUIDELINES.md](UI-GUIDELINES.md).

### The document

A JSON object, version 7. Coordinates are on a grid of 10.

| Field | Holds |
|---|---|
| `version`, `name`, `lang` | 7; the module's name; `vhdl` or `verilog` |
| `sheet` | `w`, `h`: 1700 × 1100 when new, at least 400 × 300 |
| `symbols` | `id`, `type`, `x`, `y`, `rot` (0, 90, 180, 270), `mirror`, `name`, `params`; an HDL block's `hdl` |
| `wires` | `id`, `points`; optional `bus`, `curve` |
| `labels` | the net names: `id`, `x`, `y`, `net` |
| `ports` | markers: `id`, `name`, `dir` (`in`, `out`, `inout`), `width`, `x`, `y`; optional `type`, `side`, `mode`, `default` |
| `hdl` | optional: the context, generics, declarations and architecture name kept from a converted source |
| `graphics` | optional: texts, lines, rectangles, circles and arcs |
| `wireStyle` | optional: `direct` or `curved`; absent, orthogonal |
| `description`, `generatedFile` | optional: a text; the HDL file made from the schematic |

- Reading is tolerant. A missing or repeated `id` gets a new one; a rotation, direction or language that is not one takes the
  default (0, `in`, `vhdl`). A wire with fewer than two different points, a symbol with no type, a net name with no text, a
  marker with no name and a graphic with no size are dropped.
- A symbol of an unknown type, whatever its name (`constructor` too, #11419), is an empty box; the HDL skips it, with a warning.
- A document of versions 1 to 6 is converted when it opens: its symbols take their present shape and its wires follow their
  pins, so the nets and the HDL stay the same. One of version 1 or 2 whose modules are not known waits for them.
- Graphics and the wire style are the look only: the netlist, the checks and the HDL ignore them.

### Nets

- Wire ends, pins and markers at the same point connect: two pins, or a pin and a marker, need no wire. A wire that
  crosses or runs over a pin or a wire does not connect to it. A net name names the wire it is on, anywhere along it.
- A wire ended on another wire, and a pin or a marker dropped on a wire, connect there. A dot marks three or more branches.
- Wires with the same net name are one net, and so are a net name and a marker of the same name. Names ignore letter case in
  VHDL and respect it in Verilog.
- A net name is an identifier, with an optional range or bit: `d(7:0)`, `d[7:0]`, `d<7:0>`, `d(7 downto 0)`, `d(3)`. With
  the bus `d` on the sheet, `d(3)` is its bit 3, connected to it; alone, it is a net `d` of 1 bit. A bus named `d(7:4)` has
  bits 7 to 4 and is declared so; `d(4:7)` is the same bus, on the same sheet too.
- A net takes the name of its input marker, else of another marker, else of its net name, else an automatic one (`net_1`…).
- A net takes the width of its marker, else of its net name, else of its driver, else of its widest pin.
- Several tri-state outputs, bidirectional pins and bidirectional markers may drive one net. An ordinary output may not share
  a net with another output.
- A bus tap works both ways: its bits read the bus or, driven from elsewhere, drive those bits of it.
- A wire, a move or a paste that would join two nets of different names is refused, with both names. An output marker may join
  the net of another marker, not one with a net name of another name.
- A net name that another net has asks whether to connect them by name; Cancel changes nothing.
- Renaming a net renames its marker and all its net names, the others each keeping its own range. A name of only some of the
  bits is left as it is.
- A move of a junction dot that changes what is connected is made, with a warning.

### Names

- Rename…, and an instance's Instance name in Properties, accept a letter followed by letters, digits and single
  underscores, not at the end; not a reserved word of VHDL, Verilog or SystemVerilog; not the name of another instance or marker, in any letter case. A net name and
  a module's instance may have a range; a net name may be the name of a marker.
- An instance left without a name gets the next `inst_n`. A marker and a net name cannot be left empty.
- Two markers cannot have one name: the second is refused, and a net name of the same name connects to the first.
- Pasted parts whose name is taken are renamed: an instance to the next `inst_n`, a marker or a net to `_1`, `_2`…. A net name
  that is a marker's of the sheet is kept, and so joins that marker.

### I/O markers

- A marker is a port of the module: its name, direction and width, in the order of the markers.
- A new marker on a pin takes the pin's direction and width and points the way the pin does. On a wire it is an output when the
  net is driven, else an input. On an empty place it takes the direction of the last marker added.
- On an empty place, or in a rectangle, its default name is the first free one of `in1`…, `out1`… or `io1`….
- A marker connected later to pins takes their direction. One set in its Properties stays until it is connected to a new pin.
  A bus tap's pins give none.
- A marker given the name of a net asks to join it, and takes the whole width of its bus.
- A rectangle drawn with the marker tool gives a marker to each open pin and each open wire end in it, one for each net. A
  named net gives the marker its name. A wire end that is skipped is said, with the reason.
- `type` is an HDL type of the port, used as typed in the language it was typed in (the schematic's kept one, else the one the
  type is written in: `signed [4:1]` is Verilog's); in the other language only its range is, and in Verilog its sign. A width above 1 drops a one-bit type.

### Symbols placed in a schematic

| Category | Symbols |
|---|---|
| Logic | AND, OR, NAND, NOR, XOR, XNOR of 2 to 4 inputs, some of them inverted or none; INV; HDL BLOCK |
| Buffers | BUF; the tri-state buffers BUFE (enable active high) and BUFT (active low) |
| Arithmetic | ADD, SUB, COMP (`=`, `/=`, `<`, `<=`, `>`, `>=`, one or several, signed or not), CNT |
| Flip-Flops | D, T and JK, with clock enable, clear, preset, reset and set in the combinations of Xilinx's library |
| Mux | multiplexers of 1 to 4 select bits, DEMUX |
| Decoders/Encoders | DECODER of 1 to 5 address bits, ENCODER of 2 to 5 output bits (priority or one-hot) |
| Bus | BUS TAP, BUS JOIN |
| General | CONSTANT, VCC, GND |
| Device Primitives | those of a Spartan-3E or a Spartan-6, in a project of that family |
| Project modules | the modules with ports; not the schematic's own, nor a test bench |

- A gate, an inverter and a buffer have a Width of 1 to 1024 bits and work bit by bit.
- A constant's value is decimal, `0x…`, `0b…` or an HDL literal, cut or filled with zeros to its width. A value of 0s and 1s
  with no prefix is decimal; when binary was a likely meaning, a warning says so.
- An HDL block holds VHDL or Verilog text and the pins the user gives it, each with its width. It makes HDL of its own
  language only. In VHDL, where something else on the sheet reads an output port the block drives, or the block reads one
  something else drives, the port goes through a signal, `q_int`, as any output that is read, and the block's text names
  `q_int` where it named the port, its lines kept (#11588). A text that reads the output it drives itself, or that has a
  name of its own like the port's, is left as written: VHDL-93 refuses the read. A port nobody else reads and an `inout`
  one are left as written too.
- Symbol Info is each symbol's datasheet: its pins, parameters and HDL, its truth or mode table when it has one, and, in a
  project with an FPGA, its Xilinx equivalents.
- The arithmetic symbols, multiplexers, DEMUX, DECODER and ENCODER have a composition: read-only drawings of how they are
  built, level by level to the gates and, in a counter, the flip-flops. The symbol's HDL is not taken from it.
- The gates are drawn in the distinctive shapes of IEEE Std 91 (the default) or as the rectangles of IEC 60617-12. It is a
  preference of the user, not of the document, and moves no pin.

### Arrays of a module

- A module's instance with a range in its name, `reg(3:0)`, or a Width above 1 in its Properties, is that many copies, up
  to 1024. The two are the same thing: the Width writes the range. A range of one copy, `reg(2:2)`, or of more
  than 1024 is no array: Rename… refuses it and Check Schematic gives an error. Other symbols cannot be arrays.
- A pin of width *w* on *N* copies is a bus of *N* × *w* bits: each copy takes its slice.
- An input ticked in Shared pins goes whole to every copy. An input on a net already fixed at *w* bits is shared too, with a
  warning. An output shared by the copies is an error.
- The HDL has one instance per copy: `reg_3` to `reg_0`. No other instance may have a copy's name.

### The HDL made from a schematic

- what Silinx writes in the HDL of a schematic, of any other drawing and of a circuit, the comments too, has the characters of ISO
  8859-1 alone, which are VHDL-93's (#11978): `sum of m(1, 2)` for a table's minterms, `/CLR` for an overlined name; a person's own
  text, a description, may have others.
- A line over the schematic's module says the file is made from the schematic and is not to be edited. The description
  follows, as comments. The module has the schematic's name, corrected with a warning when it is not an identifier.
- The ports are the markers in their order: `std_logic` and `std_logic_vector(w-1 downto 0)` in VHDL, `[w-1:0]` in Verilog,
  unless the marker's `type` gives another range or type. In VHDL an output read inside, whole or some
  of its bits, goes through `<port>_int`, whatever drives it, whole or in parts.
- Gates, buffers, tri-state buffers, constants, bus taps and bus joins are concurrent assignments.
- Multiplexers, DEMUX, decoders, encoders, ADD, SUB, COMP, CNT and flip-flops are modules `<schematic>_<symbol>`, one for
  all those with the same options and the same pins connected, before the schematic's own and in its file.
- A module's instance is connected by port name; an open output is `open` in VHDL and empty in Verilog. A generic is written
  only when given.
- An instance name escaped in a Verilog source, `\a.b`, is an extended identifier in VHDL, `\a.b\`.
- An open input of a symbol is 0, an enable too: an open T of a BUFT enables it, an open E of a BUFE, a multiplexer, a DEMUX or
  a decoder disables it. The open clock of a flip-flop or a CNT is a signal at 0: it never changes state. But an open CE of a flip-flop or a CNT is active, their open clears, presets, resets and sets are
  inactive, and an open input of a module's instance is left undriven. Each is a warning.
- A multiplexer, DEMUX, decoder, encoder, ADD, SUB, COMP, CNT or flip-flop with no output connected is skipped, with a
  warning.
- A flip-flop starts at its INIT. By default it is 1 for those with a preset and no clear, or a set that no reset wins over;
  else 0. Clear wins over preset, and both over the clock; reset wins over set (set over reset in the set-first types), and
  both over the enable.
- Context and declarations kept from a converted source are written only in its language; in the other a warning says that the
  declarations were skipped.

### Check Schematic

It reports what the nets and the making of the HDL find. Among the errors:

- a module not in the project; a pin connected that its module no longer has, or has in another direction;
- an invalid net or marker name, or an invalid name of an instance that the HDL writes: a module's, a primitive's, an HDL
  block's (`a__b` is valid in Verilog, not in VHDL);
- a net with several names; two instances, or two markers, of one name, an array's copies included;
- a width mismatch, with the widths; a net with several drivers, with their list; an output with tri-state outputs;
- a bus tap the wrong way round, outside its bus, or with its MSB below its LSB; a net name outside its bus; a bus driven both
  by a driver and through a tap;
- an array's output shared by its copies, or a shared pin on a net of another width;
- two input markers on one net; an HDL block of another language; an invalid constant.

Among the warnings:

- an input pin, a marker or a wire not connected; a net with no driver, or with one connection only;
- a net name on no wire; a marker's net that also has another name (the marker's is used);
- an invalid name of a gate, which the HDL has only in its comments;
- a symbol out of date with its module; an array's pin shared because of its net's width; a reserved word that still compiles;
- what the HDL ties, skips or renames.

### Rearranging

- Rearrange Wires draws the wires again, the selected ones or all: only their paths change, and never to more bends or
  crossings, but for a diagonal wire or one drawn over a symbol, a pin or another wire.
- Rearrange Schematic places inputs on the left, outputs on the right and the symbols between. It is kept only when the nets,
  the check's messages, the VHDL and the Verilog are the same and nothing overlaps; else the symbols stay, their wires are
  drawn again, and it says so.
- A junction dot moves on the grid with its wires. A pin under it stays connected by a new wire.

### The MCP tools

Those that change a schematic write nothing when nothing changes. A file that is not a schematic is refused.

- `rearrange_wires`, `rearrange_schematic`, `move_junction` and `set_wire_style` do as the editor.
- `add_markers` puts markers on the open pins of one `instance` or in a `region`: one of the two, not both.
- `place_instance` places a module with its Width, shared pins and nets by name. It refuses the schematic's own module and the
  bench. `set_instance_width` sets the Width and the Shared pins of a module's instance.
- `symbol_info` gives the datasheet; `symbol_composition` the composition's levels, with the values for given inputs.
- `write_file` gives an instance with an empty name its automatic name.
- `set_schematic_symbols` sets the shapes the gates are drawn in, or says which are set. They are kept in the server's
  configuration, not in the project.

## Symbols

A module's symbol is the box its instances show. Without a symbol file it is the default: outputs on the right, the other ports
on the left, in the module's order, the name on top.

### The symbol file

`<module>.sym.json`, beside the module's source:

| Field | Holds |
|---|---|
| `version`, `kind`, `module` | 1, `symbol`, the module's name |
| `pins` | in order along each side: `name`, `side` (`W`, `E`, `N`, `S`) |
| `spacing` | between pins: 20 to 100, by tens; 20 by default |
| `width`, `height` | 40 to 2000, or `null`: automatic; never drawn smaller than the pins need |
| `title` | the module name's place: `top`, `center` or `bottom` |
| `interface` | a mark of the ports the symbol was last put in step with |

A file that is not JSON, or not an object, is not a symbol. Any other wrong value takes its default or its limit, and a pin
with no name, or named twice, is dropped, each with a message. A size is rounded up to a multiple of 10.

### The Symbol Editor

Edit Symbol makes the file, with the default symbol, when there is none. The editor changes the pins' side and order, the
spacing, the size and the name's place; Reset to Default undoes them all. The pins are the module's ports. The look
changes nothing in the HDL.

### In step with the module

- When a module's ports change, its symbol file follows: new ports on their default side, those gone removed. The console
  says which.
- An instance keeps the pins and the layout it was placed with, so a change of the module moves nothing in a schematic. It is
  out of date when a port was added or removed, or became an output or stopped being one, or when the symbol's layout
  changed; the ports' order alone does not count. Widths follow the module without an update, but for an instance with
  generics of its own.
- Update Symbol, for one instance or all those out of date in the schematic, takes the present symbol. Wires, markers and net
  names follow their pins by name. The wire of a pin removed or turned stays, unconnected, and a warning names it.
- Rename Module renames the symbol file with it.

### The MCP tools

`read_symbol` gives a module's symbol, the default one when it has no file. `edit_symbol` sets its pins, spacing, size and
title, or resets it; it writes nothing when a pin is not a port or is given twice, or a value is out of range.
`update_symbols` updates the instances given by their `id`, or all those out of date.

## State diagrams

A state diagram (`*.fsm.json`) is one synchronous state machine: states, transitions, one clock (rising edge), one reset.
Its HDL file follows [PROJECT.md](PROJECT.md); the C made from it, [SPECIFICATION.md](SPECIFICATION.md); its toolbar,
panels and keys, [UI-GUIDELINES.md](UI-GUIDELINES.md).

### The document

| Field | Holds |
|---|---|
| `version`, `kind`, `name`, `lang` | 1, `fsm`, the module's name, `vhdl` or `verilog` |
| `clock`, `reset` | `clk`; `{ name: rst, active: high or low, sync }`, by default active high and asynchronous |
| `encoding`, `style` | `binary` (default), `gray`, `onehot`, `enum`, `user`; `3process` (default), `2process` |
| `inputs`, `outputs` | `{ name, width }`, 1 to 32 bits; an output's `default` value, `0` when not given |
| `states` | `{ id, name, x, y, outputs, code?, look?, comment? }`; `outputs` maps a name to a value |
| `transitions` | `{ id, from, to, cond, outputs, bend?, angle?, look? }`, by the states' ids, in priority order |
| `initial`, `entryAngle?` | the reset state's id; the side its reset arrow comes from |

- A missing field takes its default and an unknown encoding becomes `binary`. An `initial` that is no state becomes the
  first state.
- The machine is Mealy when at least one transition sets an output, else Moore. This is worked out, never chosen: a stored
  `type` is ignored.
- A state's and a transition's *look* (colours, line, text) is saved only where it differs from the default. A look
  never changes the HDL.

### Behaviour

- At each clock edge the present state's transitions are tried in list order. The first whose condition is true is taken.
- A state has at most one *otherwise* transition. Its condition is empty, `1`, `true`, `always`, `else`, `@else`,
  `default`, `others` or `otherwise`, in any letter case. It is tried last, wherever it is listed.
- When no transition is true the machine stays in its state.
- An output has its default value, unless the state sets it, unless the transition being taken sets it.
- Outputs are combinational, never registered.

### Conditions

The same language serves an ASM chart's decisions. A state diagram's condition reads inputs only; a chart's also reads
registers, registered outputs and generics.

| Element | Written |
|---|---|
| AND | `&&` `&` `and` `.` `·` `∧` |
| OR | `\|\|` `\|` `or` `+` `∨` |
| NOT | `!` `~` `not` `/a` `a'` `¬a`, an overbar |
| XOR | `^` `xor` `⊕` |
| Comparison | `==` or `=`, `!=` or `/=`, `<` `>` `<=` `>=` |
| Shift, arithmetic | `<<` `>>`, `+` `-` |
| Bits | `x[1]`, `x(1)`, `x[3:2]`, `x(3 downto 2)`: constant indices, the higher one first |
| Literals | `5`, `2'b10`, `8'hFF`, `'1'`, `"10"`, `0x3`, `0b101` |

- `+` is OR, except inside an operand of a comparison or of a shift, where it adds.
- From the loosest to the tightest: `||`, `&&`, `|`, `^`, `&`, equality, order, shift, `+ -`, then NOT.
  `+`, `or` and `∨` bind as `||`; `.`, `·`, `and` and `∧` as `&&`: `a + b.c` is `a + (b.c)`.
- So an XOR and `|` bind tighter than `.`, `·`, `∧` and `and`: `a ^ b.c` is `(a ^ b).c` and `a | b.c` is `(a | b).c`, where
  a truth table reads `a ^ (b.c)` and `a | (b.c)`. Either beside such an AND without parentheses gives a warning, with both
  readings. Beside `&&` and `&` it gives none.
- Two operands side by side, real numbers and x or z digits are errors, as are more than 128 nested levels.
- Values are unsigned and widths follow Verilog's rules in both languages: a result wraps, and a literal with no size has
  32 bits. A multi-bit value on its own means "not zero".
- A condition is kept as typed; an overbar is saved as `/`. The Boolean Notation setting (engineering, slash, logic, VHDL,
  Verilog) decides how the transition table shows conditions and how a conversion from HDL to a state diagram writes them.
  It does not rewrite typed ones.

### Outputs

- An output is written `z=1`, `z<=1`, `z:=1`, or `z` alone for 1. Several are separated by a comma, a semicolon or a new line.
- A value is a constant, never an expression. It may be a don't care, whole (`X`, `-`) or in some bits (`"1X0"`, `3'b1x0`).
- An arrow's label is `condition / outputs`. The last `/` that leaves valid outputs after it and a valid condition before it
  separates the two, so a `/` that means NOT stays in the condition.

### State encoding

The initial state takes the first code and the others follow in list order.

| Encoding | Codes |
|---|---|
| binary, gray | the shortest width that counts the states, at least one bit |
| one-hot | one bit per state, the initial state's bit 0 |
| enumerated | a VHDL enumerated type; in Verilog binary constants; no `fsm_encoding` attribute in either |
| user-defined | each state's own code, 32 bits at most; the register has the longest one's width, shorter ones zero-extended |

- Typing a state's code in its Properties makes the encoding user-defined, and the other states keep the codes they had.
- The typed codes stay in the document under another encoding, unused and unchecked.

### Check State Diagram

**Errors.** With one, no HDL is made and the diagram does not run:

- a name missing, not valid, reserved or used twice:
  - a valid name is a letter, then letters, digits and single `_`, not at the end;
  - VHDL's reserved words count in any letter case, Verilog's as written; a state's name may be a reserved word;
  - the module, the clock, the reset, the inputs and the outputs have different names, whatever the letter case, and none of
    the generated HDL's own, such as `state_reg` and each state's constant, `S_<state>`; the message says what has the
    name; the states' names differ from one another in the same way, but a state may
    be named as an input;
- a width that is a number but not a whole one from 1 to 32; an output value that is not a constant; a value given to a
  non-output;
- a transition from or to a state that does not exist; two otherwise transitions in a state;
- a condition not valid (with its column when it is known), or one that reads an output or a name that is not an input;
- under the user-defined encoding, a code missing, not binary, over 32 bits, or equal to another once zero-extended.

**Warnings**: a diagram with no states; a Verilog reserved word in another letter case, such as `Wire`; a value that does not
fit its output's width; a look that is not valid, drawn as the default one; an XOR or a `|` beside a Boolean AND with no
parentheses (above, under Conditions); a state that cannot be reached from the initial one, or has no exit; a transition never taken; two
transitions both true for some input, with an example; an output that always keeps its default value.

**Information**: input combinations no transition covers, for which the machine stays, in a state with a transition to
another state; conditions on more than 16 input bits, checked on random combinations instead of all. Combinations tried at
random never make a transition said never taken, nor a state said unreachable: over 16 bits, only a condition whose own
inputs have 16 bits or fewer, all their values tried, is said never true.

Transitions never taken, overlaps and uncovered cases are analysed only when the other checks find no error. Two transitions
to the same state with the same outputs are no overlap.

### Generated HDL

- The module's ports are the clock, the reset, the inputs, then the outputs. A header comment lists the states,
  their codes (but for a VHDL enumerated type) and the transitions.
- Three processes: state register, next-state logic, output logic. The two-process style joins the last two. A
  diagram with no outputs has no output logic.
- The register `state_reg` powers up in the initial state, and the reset takes it there. Each state is
  `S_<name>`, a constant or a value of VHDL's enumerated type. Except for the enumerated encoding, `fsm_encoding` is `user`.
- The next state defaults to the present one and every output to its default value, so no latch is inferred. The transitions
  are an `if` / `elsif` chain in priority order. An unused code goes to the initial state, the outputs at their defaults.
- A don't care is `'-'` in VHDL and `x` in Verilog.
- A diagram with no states still gives its module, with the outputs at their defaults and no register.

### Tables

- **Transition table**: one row per transition in the order tried, and an *otherwise (stays)* row where one is needed. A state
  with no transition has one row, its condition `1`. In a diagram with errors only such a state shows that it stays.
- The table has codes except under the enumerated encoding. It is also an editor: state name, condition, next state,
  outputs, and the code under the user-defined encoding. Outputs typed in a row go to the state in a Moore machine; in a
  Mealy one to the transition, or to the state from an *otherwise (stays)* row. Another next state given to an *otherwise
  (stays)* row makes an `else` transition. A refused change leaves the diagram as it was and says why in the console.
- **State table**: one column per input combination, up to 6 input bits.
- **Encoded table**: state bits, next-state bits and outputs, unused codes as don't cares; for the binary, gray and
  user-defined encodings, up to 10 state and input bits together. Like the state table, it needs a diagram
  without errors; it also needs a state.
- **Create Boolean Algebra** makes truth tables of the encoded table: `<name>_next` and, when there are outputs, `<name>_out`.
- The **schematic**, a read-only view under the encoded table's limits, has one flip-flop per state bit, and gates.

### Conversions

- **An HDL module to a state diagram.** The diagram becomes the module's base; the HDL file stays as it is until the diagram
  is edited. The module is read as an ASM chart first, with a chart's refusals (below, under ASM charts).
- An HDL module or a chart is also refused, with the reason, when, among others, it has internal registers, generics,
  registered outputs, synchronised inputs or logic that runs on every cycle, or gives an output a value that is not constant.
- **An ASM chart to a state diagram** makes a new module, `<name>_fsm`, and **a state diagram to an ASM chart** makes
  `<name>_asm`. Neither stays linked to its source. A diagram or a chart with errors is refused, with them, and so is
  a chart with an input or an output of more than 32 bits, a diagram's limit, or with more than 4096 paths from a state.
- In the chart each condition is a decision, in priority order, and each transition's outputs a conditional output box. A
  user-defined encoding becomes binary, a chart having no codes of its own, with a warning when its codes are not those
  that binary gives.

### MCP tools

- `check_drawing` gives the editor's Check. `set_fsm` sets outputs, look, condition, encoding or coding style, or arranges
  the diagram. `edit_fsm` makes the transition table's edits, renames a signal, and deletes or moves several items.
- A refused value writes nothing; a condition that is not valid is written, with its error returned. A change writes the
  diagram and makes its HDL again, or returns the errors that prevent it.
- `convert_module` and `convert_drawing` convert; `convert_module` refuses to overwrite a drawing.

## ASM charts

An ASM chart (`*.asm.json`) is a state machine drawn as boxes. It can also hold a small data path.

### The document

| Field | Holds |
|---|---|
| `name`, `lang`, `clock`, `reset` | as a state diagram's |
| `initial` | the reset state's id, the first state when empty |
| `encoding` | `binary`, `gray`, `onehot` or `enum`; no user-defined codes |
| `inputs` | `{ name, width, sync? }`, 1 to 256 bits; `sync` puts two flip-flops on the input |
| `outputs` | `{ name, width, default, registered }`, 1 to 256 bits |
| `generics?` | `{ name, default }`, a non-negative integer |
| `registers?` | `{ name, width, init }`; the width a number, or an expression of generics with `+ - * /` and `clog2( )` |
| `nodes` | the boxes, each with its `id`, its place and what its type holds |
| `edges` | `{ id, from, to, port }`; the port is `next`, `true`, `false`, or a case box's value |

### Boxes

| Box | Holds | Exits |
|---|---|---|
| State | a name and actions, done all through the state (Moore) | one |
| Decision | a condition | 1 and 0 |
| Case | an input, a register, a registered output or a slice of one | one per value or values (`00`, `0\|1`), or `others` |
| Conditional output | actions, done when the path goes through it (Mealy) | one |
| Every cycle | a name and actions, done in every cycle beside the states | one, optional |

- An action is `target = expression`, or `target` alone for 1. In an action `+` always adds.
- Every loop goes through a state. Paths may join again.
- Every-cycle blocks hold decisions and conditional outputs, not case boxes. Their exits may stay unconnected. They never
  reach a state, are never entered, and no two assign the same target.

### Behaviour

- A combinational output has its default value unless an every-cycle block, the present state or its path assigns it. It
  cannot be read.
- An assignment to a registered output or a register gives its next value, loaded at the clock edge. Without one it holds.
  The reset gives it its default or `init` value. It can be read in conditions and expressions.
- A synchronised input is read two cycles late.
- Assignments apply in this order, the last one winning: every-cycle blocks, the state's actions, the path's actions.
- Only a combinational output takes a don't care.

### Validate

**Errors.** With one, no HDL is made and the chart does not run:

- names as a state diagram's, but an input or output may be named as the module; the names made from a chart's own are taken
  too: a registered output's `_reg` and `_next`, a register's `_next`, a synchronised input's `_meta` and `_sync`, `S_<state>`;
- a width, a generic, a default or a reset value not valid; an `initial` that is no state; boxes but no state; two states or
  two every-cycle blocks of one name;
- outside the every-cycle blocks, a decision without its 1 or 0 exit, or a state or conditional output box without an exit;
- a case box without exits, or on anything but what the table of boxes lists; two connections on one exit; a connection to a
  box that does not exist;
- a case value repeated, not a number or too wide; values left out with no `others`, which over 16 bits is required;
- a loop without a state; a breach of the every-cycle rules; a box shared by an every-cycle block and any
  other block;
- a condition or an action that is not valid, reads an unknown name or a combinational output, or assigns an input, a
  generic or an unknown name.

**Warnings**: an empty chart; a Verilog reserved word in another letter case; a value truncated to its target's width; a
literal wider than what it is compared with; in a decision or an action's value, an XOR or a `|` beside a Boolean AND with
no parentheses, as in a state diagram's condition; a target assigned twice in one box; both exits of a decision going to the same
box; a decision without exits in an every-cycle block; an `others` never taken; a box or a state that cannot be reached.

**Information**: a box shared by several states, whose logic is repeated for each. Decisions always true and outputs never
set are not looked for.

### Generated HDL

- It is a state diagram's three-process HDL: the same state constants, reset, defaults and unused codes. There is no
  coding style to choose.
- A registered output has a register `<name>_reg`, which drives the port. Generics are VHDL generics or Verilog parameters.
- A case box is a `case` statement; in VHDL, a case box on a slice of several bits is an `if` chain.
- A state whose logic takes more than 200 000 statements is refused.

### Conversions

- **An HDL module to an ASM chart.** The chart becomes the module's base, as a state diagram does. Silinx's own HDL reads
  back as the same chart. Hand-written machines of one, two or three processes are read too, in VHDL and Verilog.
- Logic that does not depend on the state becomes every-cycle blocks, and other registers internal registers.
- It is refused, with the reason, when, among others, it has no clocked process, no reset, a falling-edge clock, a second
  state register, instances, variables, signed ports, variable indices, concatenations, an output that would infer a latch,
  or more than 256 decisions on a path of a state.
- State codes that follow no standard encoding become binary, with a warning.
- The MCP's `check_drawing`, `convert_module` and `convert_drawing` serve charts as they do state diagrams. `set_fsm` arranges a
  chart and sets its encoding. The boxes themselves are changed by writing the file.

## Truth tables

A truth table is a combinational module of one-bit inputs and outputs, with one value per output and row. Its file is
`<name>.bool.json`; `<name>.tt.json` is read and saved the same way. Its generated file and its place in the project are
in [PROJECT.md](PROJECT.md), its Try it in [SPECIFICATION.md](SPECIFICATION.md#a-boolean-algebra-tried-in-its-editor).

### The document

| Field | Holds | When missing or not valid |
|---|---|---|
| `name`, `lang` | the module's name; `vhdl` or `verilog` | `truth_table`; `vhdl` |
| `inputs` | 1 to 16 names, the first the most significant bit of a row's number | none, an error |
| `outputs` | 1 name or more, as many as the table's size allows | none, an error |
| `table` | per output, 2^n characters, row 0 first: `0`, `1` or `X` (don't care; `-` is read as `X`) | `0` |
| `exprs` | per output, the expression as it was typed | no expression |
| `form`, `forms` | the table's logic form; per output, its own when it is another | `sop` (a new table: `gates`) |
| `solutions` | per output, the minimal SOP and POS used, counted from 0 | the first |
| `kmapOrder`, `notation`, `notes` | the map's order, the table's own notation, the notes | by columns, the Settings', empty |

- An input past the 16th is dropped when the file is read.
- A table has at most 2 097 152 values in all, outputs × 2^inputs: 32 outputs of 16 inputs, 2048 of 10 (#11424). A larger one
  opens, to be corrected, with the error "the truth table has 65536000 values (outputs × 2^inputs), more than the limit of
  2097152": no HDL, schematic or Try it is made of it. A change that would make one is refused, in the editor and in the MCP.
  It is told before any column is filled, so that a small file takes little memory (#11803): such a table keeps the rows its file
  gives, and those missing are 0 again once it is within the limit.
- An input's or an output's name is a letter, then letters, digits and single `_`, not ending in `_`. So is the module's
  in VHDL; in Verilog it may have `__` or end in `_`.
  The module, the inputs and the outputs have different names, letter case ignored. A new
  input's or output's name is not a reserved word of VHDL, Verilog or SystemVerilog.
- With errors, the table's generated file is left as it was, and the table is not tried.

### Editing

- A click on an output cell, in the table or on the map, changes it `0`, `1`, `X`, then `0` again.
- An expression fills its output's whole column, with no don't cares, and is kept. A cell changed takes the output back
  to its first minimal solutions.
- One name changed in place is a rename: its rows or its column stay, and an input's new name goes into the
  expressions. Two inputs changed at once are two removed and two added.
- An input added leaves every output independent of it. An input removed keeps the rows where it is 0. Both remove the
  expressions. An output added is all `0`, in the least gates form.
- A column moved sorts the rows again in the new order; the function, the expressions and the forms stay.
- A change refused (no input, more than 16, no output, a name not valid) changes nothing; the console says why.
- **Algebra from Module** gives the table the inputs, the outputs and the rows of a combinational module, simulated for
  every input combination (up to the table's 16 inputs), one name per bit of a vector (`a_1`, `a_0`), and clears the expressions. An output value
  that is neither 0 nor 1 becomes `X`, with a warning. It refuses a module that does not compile, one with a clock, with
  latches, with too many input bits or values in all, with no input or output, or with an `inout`, `integer` or `boolean` port.
- **The wizard** takes the names, or one expression: `F = A·B' + C` gives the output `F`, the inputs
  in their order of appearance and the column.

### Results and minimisation

For the output in front, in this order. Each result gives its expression, terms, literals, gates by type and delay.

| Result | Form | What it is |
|---|---|---|
| Least gates, Least delay | `gates`, `delay` | the best of the minimal SOP and POS, the XOR, the NAND and the NOR forms |
| Karnaugh map, SOP or POS | `sop`, `pos` | the minimal form of the map's groups; up to 6 inputs |
| Quine-McCluskey, SOP or POS | `qsop`, `qpos` | the minimal form by the algorithm, with its steps; up to 16 inputs |
| Canonical SOP and POS | `csop`, `cpos` | every minterm (Σm) or maxterm (ΠM), every input in each term |
| XOR form | `xor` | only when it is simpler than the minimal SOP and POS; up to 6 inputs |
| NAND form, NOR form | `nand`, `nor` | the minimal SOP in NAND gates only, the minimal POS in NOR gates only |

- **Minimal** is the fewest terms, then the fewest literals. Don't cares are used as 0 or 1, whichever is simpler. The
  canonical expressions leave them out; their lists give them apart, `+ d(…)` and `· D(…)`.
- **Several minimal solutions**: up to 64 are listed and one is chosen on the map. The map's result, the NAND and NOR
  forms and the generated file use it. Quine-McCluskey's result is one solution.
- **Gates** count each symbol once. An AND or OR has up to 5 inputs, a NAND, NOR or XOR up to 4; a wider one is split.
  A complemented input of an AND, OR, NAND or NOR is part of that gate; an XOR's is an inverter, and in the NAND and
  NOR forms it is a gate. The **delay** is the gates on the longest path. Each breaks the other's ties.
- **Simpler**, for the XOR form, is fewer literals, or as many and fewer two-input operators. An output set to `xor`
  that has no simpler XOR form uses its minimal SOP.
- **Past 6 inputs** there is no Karnaugh map, which the console says; `sop` and `pos` are then Quine-McCluskey's.
- **Bounds**: the module's searches are bounded by work, not by time, so a table always gives the same module. Past
  about 20 000 implicants Quine-McCluskey uses a cover heuristic. Its result not proven minimal is a warning.
- **The map** is in Gray order, the most significant variables on the columns or, by the table's choice, on the rows.
  5 inputs make two 4 × 4 maps and 6 make four. Its groups are of 1s for SOP and of 0s for POS; one that wraps round
  an edge is open there. In 3D, 3 inputs are on a cylinder, 4 on a torus, 5 or 6 in layers. A table opens with its map flat.

### What is generated

One assignment per output, in the output's form, in VHDL or Verilog, with no clock. Comments give each output's
minterms, its expression with its form and cost, and its don't cares. A don't care has the 0 or 1 that the form gives
it. The schematic has the same gates as the module.

In the MCP server, `set_output_logic` sets an output's form or solution or the names, duplicates an output or fills the
table from a module, and makes the file again. `related_view` gives `results` and `schematic`. `check_drawing` does not
take a truth table.

## Boolean algebra

An expression is typed in an output's field, in the wizard, or in the text of a handwriting dialog.

| Operation | Written |
|---|---|
| NOT | `/a`, `~a`, `!a`, `¬a`, `not a`, `a'`, a bar over it |
| AND | `a.b`, `a·b`, `a*b`, `a & b`, `a && b`, `a ∧ b`, `a and b`, `a b`, `a(b + c)` |
| XOR | `a ^ b`, `a ⊕ b`, `a xor b` |
| OR | `a + b`, `a \| b`, `a \|\| b`, `a ∨ b`, `a or b` |
| Complemented | `nand`, `nor`, `xnor`, `~^`, `^~` |
| Constants | `0`, `1`, `'0'`, `'1'`, `1'b0`, `1'b1` |

- NOT binds first, then AND, then XOR, then OR. `nand` binds as AND, `xnor` as XOR and `nor` as OR.
- The styles may be mixed in one expression. Names and words are read in any letter case.
- When every input is one letter, a run of letters is a product: `ab'c` is `a.b'.c`. With a longer name among
  them a product needs an operator, a space or a bracket; `ab` is then an unknown variable, and the message says how.
- `/` before a run negates its first letter only: `/ab` is `/a.b`. `~ab` and `/(ab)` negate the product.
- `.` is always AND: `1.0` is 1 AND 0. A comparison, an index and any number but 0 and 1 are refused.
- An expression is refused with a message and, where there is one, its position: an unknown variable (the inputs are
  listed), a bracket not closed or not opened, an operand missing, nothing typed, more than 128 levels of nesting.

## Boolean Notation

The notation is how Silinx writes the Boolean expressions that it derives. There are five:

| Id | Name | Example |
|---|---|---|
| `engineering` | Electronics / Engineering, the default | `a̅.b + c` |
| `slash` | Text only | `/a.b + c` |
| `logic` | Logic / Set theory | `¬a ∧ b ∨ c` |
| `vhdl` | VHDL | `(not a and b) or c` |
| `verilog` | Verilog | `(~a & b) \| c` |

- **Whose it is**: *Settings ▸ Boolean Notation* is the user's, kept by the browser. The MCP server keeps its own. A
  truth table may have one of its own, saved in its file, which wins for that table.
- **What it writes**: a table's results and its map's groups; a state diagram's tables; the conditions that a
  conversion writes, a Petri net's state diagram's among them.
- **What it leaves alone**: what the user typed, the generated file and the function. An expression or a condition is
  typed in any notation, whatever the one chosen, and stays as it was typed.
- **Bars** are only drawn. Silinx writes a condition with no bar: the engineering notation writes it as text only does.
  With the engineering notation, a condition typed with `/` is drawn with bars.
- **Reading back**: a table's expression shown in any of the five reads back as the same function.
- **Conditions** also have comparisons, arithmetic and buses. A bitwise operator on a bus keeps its own sign where the
  notation's would mean another thing. In a condition a space is not an AND, and `^` and `|` bind before `.`,
  unlike in a truth table (above, under a state diagram's Conditions).

In the MCP server, `set_notation` reads or sets the server's notation or, with a project and a path, a table's own;
`settings` removes the table's. `related_view` takes a notation for one call.

## Petri nets

A Petri net is a synchronous controller drawn as places, transitions and arcs, in `<name>.pn.json`.

### The document

| Part | Holds | Limits and defaults |
|---|---|---|
| the net | `name`, `lang`, `description`, `clock`, `reset` (name, active level and `sync`) | `clk`; `rst`, active high, synchronous |
| inputs, outputs | a name and a width | 1 to 32 bits |
| place | `name`, `tokens` (initial), `capacity`, `outputs` while marked | capacity 1 to 255, 1 by default |
| transition | `name`, `guard`, `outputs` for the cycle after it fires | no guard: always true |
| arc | `from`, `to`, `weight`, `inhibitor` | weight 1 or more, 1 by default |

- An arc joins a place and a transition; an inhibitor arc goes from a place to a transition. The editor refuses any
  other arc.
- The transitions' order in the file is their priority, the first the highest.
- A guard is a condition on the inputs, written as a state diagram's. It has no otherwise: empty, `1`, `true` and
  `always` are always true. An output's value is a constant.
- The reset is asynchronous only with `"sync": false`, set in the file; Properties show which it is.
- In a file, an arc and an inhibitor arc from the same place to the same transition are no error.

### Firing

A transition is **enabled** when each place it takes from holds the arc's weight, each inhibiting place holds fewer
tokens than the arc's weight, and each place it fills stays within its capacity, what it takes from it counted out.

- **The token game** fires one enabled transition whose guard is true.
- **The clock step** is the hardware's. The transitions whose guard is true are taken in priority order, and each fires,
  once, if it is still enabled after those before it.
- **A conflict**: the higher priority takes the tokens, and also the room left in a place.
- **Synchronisation**: a transition with several input places waits for all of them. Transitions that do not compete
  fire in the same step.
- A token put in a step is not taken in that step. Inhibitor arcs read the marking at the start of the step.
- An output is the OR of the values of the marked places and of the transitions fired at the last step; 0 with none. A
  value is cut at the output's width, in Try it as in the module.

Try it plays both from the initial marking, with a random firing and a run of clock steps. The module, in VHDL or
Verilog, does the clock step on the clock's rising edge: a flip-flop per place of capacity 1, a counter for a greater
one, a register per transition with outputs, and a reset to the initial marking: synchronous, or asynchronous when the
net's `reset.sync` is false, in the module and in the net's chip on the bench. A net with errors makes no module.

### Checks

The console has the errors and warnings after every change. **Check** adds the token game's when there is no error.

- **Errors**: a name not valid, reserved (a place's and a transition's may be) or used twice; more initial tokens than
  the capacity; a guard that does not parse, that names an output or anything else that is no input (letter case counts,
  in VHDL too), or that is an otherwise (`else`, `@else`, `others`, `default`, `otherwise`); an output the net does not
  have, or a value that is not a constant; an arc that joins two of a kind; an inhibitor arc from a transition; two arcs
  that take, or two that put, tokens between the same place and transition.
- **Warnings**: a place or a transition not connected; a transition that takes no token, so fires on every edge while
  its guard is true; an arc, not an inhibitor one, whose weight is past its place's capacity, so its transition never
  fires; an output's value that does not fit in its width; in a guard, an XOR or a `|` beside a Boolean AND with no
  parentheses, as in a state diagram's condition; a module's, clock's, reset's or port's name reserved only in a later
  VHDL, as `context`.
- **From the token game**, warnings: a transition that no reachable marking enables; a deadlock that can be reached,
  with a shortest firing sequence to it. In a net with inhibitor arcs the clock step's markings count too, as in the
  Analysis, and a deadlock that only the token game reaches is said so. Past 20 000 markings, or in a net with no transitions, Check says nothing of
  either.

### Analysis

The analysis explores the token game from the initial marking and ignores the guards, so a deadlock it reports may be one
that the guards never allow. With no inhibitor arc, the hardware's markings are among those it finds. With inhibitor
arcs they may not be: two transitions, each inhibited by the place the other fills, fire in one clock step but never one
after the other in the token game. So in a net with inhibitor arcs it explores the clock step too, from each marking: a
transition with a guard fires or not, one with none fires. A step of several transitions is written `t1+t2`, and a deadlock
that the clock step does not reach is said to be the token game's.

| It says | Meaning |
|---|---|
| Bounded | safe (at most 1 token in each place), or the most tokens in one place |
| Deadlocks | the markings where no transition can fire; the first 20 with a shortest way there |
| Live, Reversible | every transition can always fire again; the initial marking can always be reached again |
| Conservative | every place is in a P-invariant |
| Each place, each transition | its most tokens and the bits they need; live, can fire but not always again, or never fires |
| Invariants | the minimal P-invariants with their sum, and the minimal T-invariants |
| Reachability graph | the first 200 markings |

- It stops at 20 000 markings, or past 1024 clock steps at a marking or 200 000 in all, and says that its results are partial. Live and Reversible are then unknown. Bounded is
  unknown, with the most tokens found, unless a place has reached the net's greatest capacity, which settles it. With no
  deadlock found, it says none in the markings explored; with some, at least that many. A place below its capacity may
  hold more than was found, and a transition not seen firing did not fire in the markings explored. In the graph, a
  marking not explored to the end finishes in `…`, not as a deadlock.
- A net with no transitions is not live, and its marking is a deadlock.
- The invariants come from the arcs alone, inhibitor arcs left out, so a partial graph does not change them nor
  Conservative. Past 5000 rows of work they are not computed, and Conservative is unknown.

### The state diagram

A net has a read-only state diagram of its controller. It follows the clock step, guards included. A state is a
reachable marking, with the transitions with outputs that fired at the last edge, named by its marked places: `2·buf`
for two tokens, `∅` for none. A condition combines the guards, minimised; combinations that no input value gives are
don't cares, up to 12 input bits. A state that stays has no arrow. It has at most the first 200 states. When more than
10 guarded transitions may fire at one marking, it is refused.

### PNML and the MCP server

- **Export** writes a place/transition net, the capacities, guards, outputs, ports, clock and reset as Silinx's own
  data. An exported net reads back the same, but for its generated file.
- **Import** puts the net of a `.pnml` or `.xml` file in place of the open one, which keeps its name, language and
  generated file. Another kind of file and XML with a DTD are refused; XML with no net in it gives an empty net.
- From another tool's file, names become identifiers and items with no position are laid out in rows. A place's
  capacity is its initial tokens, at least 1, so a net meant to have no limit is limited until its capacities are set.
- In the MCP server, `pnml` does both through the exchange folder; an import keeps a version of the project first and
  makes the net's file again. `check_drawing` is Check. `related_view` gives `analysis` and `fsm`, the state diagram.

The wizard takes a template, the ports, the clock and the reset (active high). The templates are Empty, a cycle of 2 to
32 places, producer/consumer with a buffer of 1 to 255, mutual exclusion, fork/join, and a semaphore of 1 to 255
resources and users.

## A schematic drawn by hand

Handwritten Schematic, in the Schematic editor, reads a circuit drawn with a pen, a finger or the mouse. It reads in the
browser, with no network, a moment after each stroke.

### What it reads

- AND, OR and XOR gates, a triangle as a buffer, and a small circle at the output as an inversion: NAND, NOR, XNOR, NOT.
- Two inputs or more: up to 5 for AND and OR, 4 for NAND, NOR, XOR and XNOR; one for a buffer or a NOT.
- Flip-flops as boxes with their pins written inside: D, T, or J and K; C, CLK, CK or a wedge; CE or EN; CLR, PRE, R, S; Q, Q̄.
- Wires, with T junctions, and the inputs' and outputs' names at the wires' ends. Every net is 1 bit wide.

### What it says

Create Schematic waits until there is no error:

- nothing drawn, or no gate found; a gate with a wrong number of inputs, or no wire from its output;
- two outputs joined; two names on one net; one name on two nets; a name emptied, or one Rename… refuses: not an identifier,
  a reserved word, `a__b`, `a_`, an instance's name;
- a wire that starts at no output and no name;
- a flip-flop with an unknown pin, a pin with two wires or none, no data input, no clock, no wire from its outputs, or a
  combination of pins the library does not have.

These are warnings and do not stop it: an output with no name (it gets `out1`…), a name at no wire's end, a wire end that
touches nothing.

The user corrects each gate's type and each name in the dialog; a flip-flop's type is read from its pins. The corrections
that show another outline of a gate, or other letters in the same places, are kept in this browser and used in later
readings.

### What it makes

- The symbols are placed where they were drawn, with markers and routed wires. The gates are `U1`, `U2`… from the left.
- A wire that could not be routed clear of the others is drawn all the same, with a warning in the console.
- A Q̄ output is an inverter after Q.
- It replaces the schematic's symbols, wires, markers and net names, as one Undo step. The language, the description, the
  graphics and the kept HDL stay, and the sheet does not shrink.

## An expression or a table written by hand

The truth table editor has two dialogs, each with a pad for a pen, a finger or the mouse. The text read is shown for the
user to correct, and only that text is used.

- **The pad**: once a pen has written, a touch does not write. The view, zoomed or moved, never changes the reading.
  The ink is read again after each stroke; a correction typed is what is inserted.
- **Copy Drawing** gives the strokes as text and **Paste Drawing** loads it. A text that is not a drawing, a drawing of
  another version and one made for another dialog are refused.
- **The user's handwriting**: the user saves samples of a symbol, and the characters corrected in an expression become
  samples too. The browser keeps them; they are preferred to the built-in ones, and the user can forget them.

**An expression** is an equation a line, `F = A·B' + C`. Several need a name each. When every input's name is letters
only, a run of letters is a product of one-letter inputs. A symbol not recognised is `?`, with a warning; of symbols
written alike, the reading that parses is taken. Text that parses is shown in the text only notation. Insert replaces
the table's inputs, outputs, columns and expressions in one step of Undo. It is refused with no input, more than 16, an
output named twice or also an input.

**A table** has its names in a header, over a row of `0`, `1` or `X` for each combination. An upright line ends the
inputs (in a full grid, the double one); with none, the last column is the output, with a warning. Its text is
`A B | F`, then a row a line, of 1 to 6 inputs. A row of another length, an input not 0 or 1, an output not 0, 1 or X and a
combination repeated with other outputs are errors, as is a name a truth table does not accept. A combination missing is
a warning, and its outputs are 0. Fill Table replaces the inputs, the outputs and the columns in
one step of Undo.
