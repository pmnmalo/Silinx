# Verilog: the matrix of the standards' check

Part of [the report of 2026-12-30](../2026-12-30-standards-audit.md) (#11957): a row for each design, at commit
`7256b2f6db`. "Synthesis" is its front end; –: not asked (a design with waits). No issue: the rule is in none.

## Verilog: IEEE 1364-2005

133 designs. illegal error in the simulation: 1; illegal right: 31; illegal taken, nothing said: 17; illegal taken, with a warning: 9; legal refused with a message: 9; legal right: 61; legal wrong value: 5.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | Icarus / Verilator | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| num-forms | 3.5 | numbers: sizes, bases, underscores, spaces | legal | passes | – | takes / takes | wrong value | #11962 |
| num-ext | 3.5.1 | x and z at the left extend, a cut value | legal | passes | – | takes / takes | right |  |
| num-pow | 3.5.2 | reals | legal | passes | – | takes / takes | right |  |
| num-real-exp | 3.5.2 | a real with an exponent and no point | legal | error | – | takes / takes | refused with a message | #10572 |
| num-real-nodigit | 3.5.2 | a real with no digit after its point | illegal | error | – | refuses / refuses | right |  |
| num-real-nolead | 3.5.2 | a real with no digit before its point | illegal | error | – | refuses / refuses | right |  |
| num-digit | 3.5.1 | a digit its base has not | illegal | error | – | refuses / refuses | right |  |
| num-neg-size | 3.5.1 | a size of 0 | illegal | passes | – | refuses / takes | taken, nothing said | #11960 |
| str-esc | 3.6.3 | escapes in strings | legal | passes | – | takes / takes | right |  |
| id-esc | 3.7.1 | escaped identifiers | legal | passes | – | takes / takes | right |  |
| id-dollar | 3.7 | a $ inside a name, names by case | legal | warning | – | takes / takes | right |  |
| id-digit | 3.7 | a name that starts with a digit | illegal | error | – | refuses / refuses | right |  |
| id-res | 3.7.2 | a reserved word as a name | illegal | error | – | refuses / refuses | right |  |
| id-svword | 3.7.2 | words only SystemVerilog reserves: logic, bit, do, final | legal | error | – | refuses / takes | refused with a message |  |
| attr | 3.8 | attributes | legal | passes | – | takes / takes | right |  |
| comment | 3.3 | comments, not nested | legal | passes | – | takes / takes | right |  |
| init-reg | 4.2.2 | the first values: x, z, 0.0 | legal | passes | – | takes / takes | right |  |
| vec-dir | 4.3 | vectors of both directions, with negative bounds | legal | passes | – | takes / takes | right |  |
| vec-oob | 5.2.1 | a bit out of range is x, written it does nothing | legal | passes | – | takes / takes | right |  |
| part-idx | 5.2.1 | an indexed part select | legal | passes | – | takes / takes | right |  |
| part-oob | 5.2.1 | a part partly out of range | legal | passes | – | takes / takes | right |  |
| part-var | 5.2.1 | a part select with variable bounds | illegal | passes | – | refuses / refuses | taken, nothing said | #11960 |
| part-rev | 5.2.1 | a part select against its direction | illegal | error | – | refuses / takes | right |  |
| sel-scalar | 5.2.1 | a bit of a scalar | illegal | passes | – | refuses / refuses | taken, nothing said | #11960 |
| mem | 4.9 | memories, arrays of several dimensions | legal | passes | – | takes / takes | right |  |
| mem-whole | 4.9.3 | a whole memory assigned | illegal | passes | – | refuses / takes | taken, nothing said | #11960 |
| param | 4.10 | parameters, localparam, with a type and a range | legal | passes | – | takes / takes | wrong value | #11962 |
| param-assign | 4.10 | a parameter assigned | illegal | error | – | refuses / refuses | right |  |
| localparam-over | 4.10.2 | a localparam given by an instance | illegal | error | refused | refuses / refuses | right |  |
| op-prec | 5.1.2 | precedence | legal | passes | – | takes / takes | right |  |
| op-arith-x | 5.1.5 | arithmetic with an x is all x | legal | passes | – | takes / takes | right |  |
| op-div | 5.1.5 | / cuts towards zero, % has the sign of the left | legal | passes | – | takes / takes | right |  |
| op-rel | 5.1.7 | relations with signs mixed | legal | passes | – | takes / takes | right |  |
| op-eq | 5.1.8 | == and === with x | legal | passes | – | takes / takes | right |  |
| op-logic | 5.1.9 | &&, | legal | passes | – | takes / takes | right |  |
| op-bit | 5.1.10 | the bitwise tables | legal | passes | – | takes / takes | right |  |
| op-red | 5.1.11 | reductions | legal | passes | – | takes / takes | right |  |
| op-shift | 5.1.12 | shifts, arithmetic too | legal | passes | – | takes / takes | right |  |
| op-cond | 5.1.13 | the conditional with x joins its sides | legal | passes | – | takes / takes | right; Silinx right by the clause (table 5-21) |  |
| op-concat | 5.1.14 | joins and repeats | legal | passes | – | takes / takes | right |  |
| op-concat-unsized | 5.1.14 | a number with no size in a join | illegal | passes | – | refuses / takes | taken, nothing said | #11960 |
| op-repeat-0 | 5.1.14 | a repeat of 0 alone | illegal | passes | – | refuses / refuses | taken, nothing said | #11960 |
| exp-width | 5.4 | the context gives the width | legal | passes | – | takes / takes | right |  |
| exp-sign | 5.5 | signed only when every operand is | legal | passes | – | takes / takes | right |  |
| exp-real | 4.8.1 | a real made an integer: the nearest, halves away from 0 | legal | passes | – | takes / takes | right |  |
| exp-str | 5.2.3 | strings as numbers | legal | passes | – | takes / takes | right; leading zero bytes printed otherwise, as Verilator |  |
| exp-case-eq-wild | 9.5.1 | casez and casex | legal | passes | – | takes / takes | right |  |
| op-red-chain | 5.1.11 | a & && missing an operand | illegal | error | – | refuses / refuses | right |  |
| op-incr | A.8 | a++, SystemVerilog only | illegal | warning | – | takes / refuses | taken, with a warning |  |
| op-pluseq | A.8 | i += 1, SystemVerilog only | illegal | warning | – | takes / refuses | taken, with a warning |  |
| asg-wire-proc | 6.2 | a wire given in a block | illegal | error | taken | refuses / refuses | right |  |
| asg-reg-cont | 6.1 | a reg given by an assign | illegal | error | taken | refuses / takes | right |  |
| asg-input | 12.3.3 | an input assigned | illegal | error | refused | takes / refuses | right |  |
| asg-delay | 6.1.3 | delays of an assign take short pulses away | legal | passes | – | takes / takes | right |  |
| asg-nba | 9.2.2 | nonblocking: a swap | legal | passes | – | takes / takes | right |  |
| asg-intra | 9.7.7 | an intra-assignment delay | legal | passes | – | takes / takes | right |  |
| asg-implicit | 4.5 | an implicit net | legal | warning | taken | takes / takes | right |  |
| asg-implicit-none | 19.2 | an implicit net under default_nettype none | illegal | warning | taken | refuses / refuses | taken, with a warning | #11958 |
| asg-undecl | 4.5 | a name never declared, read | illegal | error | refused | refuses / refuses | right |  |
| asg-undecl-proc | 4.5 | a name never declared, given in a block | illegal | error | refused | refuses / refuses | right |  |
| dup-decl | 4 | one name declared twice | illegal | warning | taken | refuses / refuses | taken, with a warning | #11960 |
| dup-port | 12.3 | two ports of one name | illegal | error | refused | refuses / refuses | right |  |
| net-multi | 7.9 | wire, wand and wor with two drivers | legal | error | – | takes / refuses | refused with a message |  |
| gate-all | 7 | the gates | legal | passes | – | takes / takes | right |  |
| gate-tri | 7.4 | tri-state gates | legal | passes | – | takes / takes | right |  |
| gate-array | 7.1.5 | an array of gates | legal | error | – | takes / takes | refused with a message | #11144 |
| gate-switch | 7.6 | switches: nmos and cmos | legal | error | – | takes / refuses | refused with a message | #11144 |
| udp | 8 | a user-defined primitive | legal | error | – | takes / takes | refused with a message | #11144 |
| beh-if-x | 9.4 | if of an x takes the else | legal | passes | – | takes / takes | right |  |
| beh-dangling | 9.4 | an else belongs to the nearest if | legal | passes | – | takes / takes | right |  |
| beh-case | 9.5 | a case: many items, default in the middle | legal | passes | – | takes / takes | right |  |
| beh-case-2def | 9.5 | a case with two defaults | illegal | passes | – | takes / refuses | taken, nothing said | #11960 |
| beh-loops | 9.6 | repeat, while, for, forever with disable | legal | passes | – | takes / takes | right |  |
| beh-fork | 9.8.2 | fork and join | legal | passes | – | takes / takes | right |  |
| beh-event | 9.7.3 | named events | legal | passes | – | takes / takes | right |  |
| beh-wait | 9.7.6 | wait of a level | legal | passes | – | takes / takes | right |  |
| beh-edge-x | 9.7.2 | posedge from x and z | legal | warning | – | takes / takes | right |  |
| beh-star | 9.7.5 | always @* | legal | passes | – | takes / takes | right |  |
| beh-always-noctl | 9.9.2 | a statement outside a block | illegal | error | refused | refuses / refuses | right |  |
| beh-if-out | 12.1 | an if of a signal outside a block | illegal | error | refused | refuses / refuses | right |  |
| beh-nosemi | 9 | a missing ; | illegal | error | – | refuses / refuses | right |  |
| beh-noend | 9.8 | a begin with no end | illegal | error | refused | refuses / refuses | right |  |
| beh-decl-unnamed | 9.8.1 | a declaration in a block with no name | illegal | passes | – | refuses / takes | taken, nothing said |  |
| beh-force | 9.3.2 | force and release | legal | error | – | takes / takes | refused with a message | #11144 |
| beh-passign | 9.3.1 | a procedural assign and deassign | legal | error | – | takes / takes | refused with a message | #11144 |
| fun-basic | 10.4 | functions, recursive automatic | legal | passes | – | takes / takes | right |  |
| fun-static | 10.4 | a static function keeps its variables | legal | passes | – | takes / takes | wrong value | #11963 |
| fun-noinput | 10.4.4 | a function with no input | illegal | passes | – | refuses / takes | taken, nothing said | #11961 |
| fun-delay | 10.4.4 | a delay in a function | illegal | passes | – | refuses / refuses | error in the simulation | #11961 |
| fun-nba | 10.4.4 | a nonblocking assignment in a function | illegal | passes | – | refuses / takes | taken, nothing said | #11961 |
| fun-output | 10.4.4 | a function with an output | illegal | passes | – | refuses / takes | taken, nothing said | #11961 |
| fun-task | 10.4.4 | a function that calls a task | illegal | passes | – | refuses / refuses | taken, nothing said | #11961 |
| fun-args | 10.4.3 | too few arguments | illegal | error | – | refuses / refuses | right |  |
| fun-args-many | 10.4.3 | too many arguments | illegal | error | – | refuses / refuses | right |  |
| fun-stmt | 10.4.3 | a function called as a statement | illegal | passes | – | refuses / takes | taken, nothing said | #11961 |
| fun-return | A.6 | return, SystemVerilog only | illegal | warning | – | refuses / refuses | taken, with a warning |  |
| task-basic | 10.2 | a task with outputs, delays | legal | passes | – | takes / takes | right |  |
| task-static | 10.2.3 | a static task called twice at once shares its arguments | legal | passes | – | takes / takes | wrong value | #11963 |
| task-expr | 10.2 | a task in an expression | illegal | error | – | refuses / refuses | right |  |
| fun-const | 10.4.5 | a constant function in a range | legal | passes | – | takes / takes | right |  |
| ins-pos-name | 12.3 | ports by position and by name, one left open | legal | passes | – | takes / takes | right |  |
| ins-mixed | 12.3 | ports by position and by name together | illegal | passes | – | refuses / refuses | taken, nothing said | #11959 |
| ins-noport | 12.3.6 | a port the module has not | illegal | error | – | refuses / refuses | right |  |
| ins-twice | 12.3.6 | a port given twice | illegal | passes | – | refuses / refuses | taken, nothing said | #11959 |
| ins-many | 12.3.5 | too many ports | illegal | error | – | refuses / refuses | right |  |
| ins-out-reg | 12.3.9.2 | an output connected to a reg | illegal | passes | – | refuses / takes | taken, nothing said | #11959 |
| ins-nomodule | 12.1.2 | a module that does not exist | illegal | error | – | refuses / refuses | right |  |
| ins-noparam | 12.2.2 | a parameter the module has not | illegal | error | – | refuses / refuses | right |  |
| ins-dotstar | A.4 | .*, SystemVerilog only | illegal | warning | – | takes / takes | taken, with a warning |  |
| ins-width | 12.3.9 | ports of other widths: cut or filled | legal | passes | – | takes / takes | right |  |
| ins-nonansi | 12.3 | the ports of 1995 | legal | passes | – | takes / takes | right |  |
| ins-signed | 12.3.9 | a signed value on a wider port | legal | passes | – | takes / takes | right |  |
| ins-array | 12.1.2 | an array of instances | legal | passes | – | takes / takes | right |  |
| ins-inout | 12.3 | an inout port both ways | legal | passes | – | takes / takes | right |  |
| gen-for | 12.4.1 | generate for, with names | legal | passes | – | takes / takes | right |  |
| gen-if | 12.4.2 | generate if and case, with no generate keyword | legal | passes | – | takes / takes | right |  |
| gen-nogenvar | 12.4.1 | a generate loop with an integer | illegal | passes | – | refuses / refuses | taken, nothing said | #11960 |
| gen-dyn | 12.4.2 | a generate if of a signal | illegal | error | refused | refuses / refuses | right |  |
| hier | 12.5 | a hierarchical name read | legal | passes | – | takes / takes | right |  |
| mod-twice | 12.1 | a module defined twice | illegal | warning | – | refuses / takes | taken, with a warning |  |
| mod-noendmodule | 12.1 | a module with no endmodule | illegal | error | refused | refuses / refuses | right |  |
| mod-inst-self | 12.1.2 | a module that holds itself | illegal | error | refused | refuses / takes | right |  |
| fmt | 17.1.1 | formats | legal | passes | – | takes / takes | wrong value | #11962 |
| fmt-time | 17.7 | $time, $realtime and timescale | legal | passes | – | takes / takes | right |  |
| strobe | 17.1.2 | $strobe, $monitor and $write | legal | passes | – | takes / takes | right; the order the language leaves free |  |
| sysfun | 17 | $clog2, $signed, $unsigned | legal | warning | – | takes / takes | right |  |
| dir-define | 19.3 | macros with arguments, ifdef, undef | legal | passes | – | takes / takes | right |  |
| dir-undef | 19.3 | a macro never defined | illegal | error | – | takes / refuses | right |  |
| dir-noendif | 19.4 | an `ifdef with no `endif | illegal | error | – | refuses / refuses | right |  |
| dir-keywords | 19.11 | `begin_keywords | legal | error | – | takes / takes | refused with a message | #11144 |
| sv-logic | A | logic in a .v file | illegal | warning | taken | refuses / refuses | taken, with a warning |  |
| sv-alwaysff | A | always_ff in a .v file | illegal | warning | taken | refuses / refuses | taken, with a warning |  |
| sync-race | 11.4 | a shift register with <= | legal | warning | – | takes / takes | right |  |

## What is synthesized, and the words of SystemVerilog as names

112 designs. illegal taken, nothing said: 14; illegal taken, with a warning: 6; legal refused with a message: 2; legal right: 88; legal wrong value: 2.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | Icarus / Verilator | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| kw-accept_on | 3.7.2 / annex B | accept_on | legal | passes | taken | takes / takes | right |  |
| kw-alias | 3.7.2 / annex B | alias | legal | passes | taken | takes / takes | right |  |
| kw-always_comb | 3.7.2 / annex B | always_comb | legal | error | refused | takes / takes | refused with a message |  |
| kw-assert | 3.7.2 / annex B | assert | legal | passes | taken | takes / takes | right |  |
| kw-bit | 3.7.2 / annex B | bit | legal | passes | taken | takes / takes | right |  |
| kw-break | 3.7.2 / annex B | break | legal | passes | taken | takes / takes | right |  |
| kw-byte | 3.7.2 / annex B | byte | legal | passes | taken | takes / takes | right |  |
| kw-checker | 3.7.2 / annex B | checker | legal | passes | taken | takes / takes | right |  |
| kw-class | 3.7.2 / annex B | class | legal | passes | taken | takes / takes | right |  |
| kw-clocking | 3.7.2 / annex B | clocking | legal | passes | taken | takes / takes | right |  |
| kw-const | 3.7.2 / annex B | const | legal | passes | taken | takes / takes | right |  |
| kw-continue | 3.7.2 / annex B | continue | legal | passes | taken | takes / takes | right |  |
| kw-context | 3.7.2 / annex B | context | legal | passes | taken | takes / takes | right |  |
| kw-cover | 3.7.2 / annex B | cover | legal | passes | taken | takes / takes | right |  |
| kw-cross | 3.7.2 / annex B | cross | legal | passes | taken | takes / takes | right |  |
| kw-do | 3.7.2 / annex B | do | legal | passes | taken | takes / takes | right |  |
| kw-endclass | 3.7.2 / annex B | endclass | legal | passes | taken | takes / takes | right |  |
| kw-enum | 3.7.2 / annex B | enum | legal | passes | taken | takes / takes | right |  |
| kw-expect | 3.7.2 / annex B | expect | legal | passes | taken | takes / takes | right |  |
| kw-export | 3.7.2 / annex B | export | legal | passes | taken | takes / takes | right |  |
| kw-extends | 3.7.2 / annex B | extends | legal | passes | taken | takes / takes | right |  |
| kw-extern | 3.7.2 / annex B | extern | legal | passes | taken | takes / takes | right |  |
| kw-final | 3.7.2 / annex B | final | legal | passes | taken | takes / takes | right |  |
| kw-first_match | 3.7.2 / annex B | first_match | legal | passes | taken | takes / takes | right |  |
| kw-foreach | 3.7.2 / annex B | foreach | legal | passes | taken | takes / refuses | right |  |
| kw-forkjoin | 3.7.2 / annex B | forkjoin | legal | passes | taken | takes / takes | right |  |
| kw-global | 3.7.2 / annex B | global | legal | passes | taken | takes / takes | right |  |
| kw-iff | 3.7.2 / annex B | iff | legal | passes | taken | takes / takes | right |  |
| kw-implies | 3.7.2 / annex B | implies | legal | passes | taken | takes / takes | right |  |
| kw-import | 3.7.2 / annex B | import | legal | passes | taken | takes / takes | right |  |
| kw-inside | 3.7.2 / annex B | inside | legal | passes | taken | takes / takes | right |  |
| kw-int | 3.7.2 / annex B | int | legal | passes | taken | takes / takes | right |  |
| kw-interface | 3.7.2 / annex B | interface | legal | passes | taken | takes / takes | right |  |
| kw-intersect | 3.7.2 / annex B | intersect | legal | passes | taken | takes / takes | right |  |
| kw-join_any | 3.7.2 / annex B | join_any | legal | passes | taken | takes / takes | right |  |
| kw-join_none | 3.7.2 / annex B | join_none | legal | passes | taken | takes / takes | right |  |
| kw-let | 3.7.2 / annex B | let | legal | passes | taken | takes / takes | right |  |
| kw-local | 3.7.2 / annex B | local | legal | passes | taken | takes / takes | right |  |
| kw-logic | 3.7.2 / annex B | logic | legal | error | refused | refuses / takes | refused with a message |  |
| kw-longint | 3.7.2 / annex B | longint | legal | passes | taken | takes / takes | right |  |
| kw-matches | 3.7.2 / annex B | matches | legal | passes | taken | takes / takes | right |  |
| kw-modport | 3.7.2 / annex B | modport | legal | passes | taken | takes / takes | right |  |
| kw-new | 3.7.2 / annex B | new | legal | passes | taken | takes / takes | right |  |
| kw-nexttime | 3.7.2 / annex B | nexttime | legal | passes | taken | takes / takes | right |  |
| kw-null | 3.7.2 / annex B | null | legal | passes | taken | takes / takes | right |  |
| kw-package | 3.7.2 / annex B | package | legal | passes | taken | takes / takes | right |  |
| kw-packed | 3.7.2 / annex B | packed | legal | passes | taken | takes / takes | right |  |
| kw-priority | 3.7.2 / annex B | priority | legal | passes | taken | takes / takes | right |  |
| kw-program | 3.7.2 / annex B | program | legal | passes | taken | takes / takes | right |  |
| kw-property | 3.7.2 / annex B | property | legal | passes | taken | takes / takes | right |  |
| kw-protected | 3.7.2 / annex B | protected | legal | passes | taken | takes / takes | right |  |
| kw-pure | 3.7.2 / annex B | pure | legal | passes | taken | takes / takes | right |  |
| kw-rand | 3.7.2 / annex B | rand | legal | passes | taken | takes / takes | right |  |
| kw-randc | 3.7.2 / annex B | randc | legal | passes | taken | takes / takes | right |  |
| kw-randcase | 3.7.2 / annex B | randcase | legal | passes | taken | takes / takes | right |  |
| kw-ref | 3.7.2 / annex B | ref | legal | passes | taken | takes / takes | right |  |
| kw-restrict | 3.7.2 / annex B | restrict | legal | passes | taken | takes / takes | right |  |
| kw-return | 3.7.2 / annex B | return | legal | passes | taken | takes / takes | right |  |
| kw-s_always | 3.7.2 / annex B | s_always | legal | passes | taken | takes / takes | right |  |
| kw-sequence | 3.7.2 / annex B | sequence | legal | passes | taken | takes / takes | right |  |
| kw-shortint | 3.7.2 / annex B | shortint | legal | passes | taken | takes / takes | right |  |
| kw-shortreal | 3.7.2 / annex B | shortreal | legal | passes | taken | takes / takes | right |  |
| kw-solve | 3.7.2 / annex B | solve | legal | passes | taken | takes / takes | right |  |
| kw-static | 3.7.2 / annex B | static | legal | passes | taken | takes / takes | right |  |
| kw-string | 3.7.2 / annex B | string | legal | passes | taken | takes / takes | right |  |
| kw-strong | 3.7.2 / annex B | strong | legal | passes | taken | takes / takes | right |  |
| kw-struct | 3.7.2 / annex B | struct | legal | passes | taken | takes / takes | right |  |
| kw-super | 3.7.2 / annex B | super | legal | passes | taken | takes / refuses | right |  |
| kw-tagged | 3.7.2 / annex B | tagged | legal | passes | taken | takes / takes | right |  |
| kw-this | 3.7.2 / annex B | this | legal | passes | taken | takes / refuses | right |  |
| kw-throughout | 3.7.2 / annex B | throughout | legal | passes | taken | takes / takes | right |  |
| kw-timeunit | 3.7.2 / annex B | timeunit | legal | passes | taken | takes / takes | right |  |
| kw-type | 3.7.2 / annex B | type | legal | passes | taken | takes / takes | right |  |
| kw-typedef | 3.7.2 / annex B | typedef | legal | passes | taken | takes / takes | right |  |
| kw-union | 3.7.2 / annex B | union | legal | passes | taken | takes / takes | right |  |
| kw-unique | 3.7.2 / annex B | unique | legal | passes | taken | takes / takes | right |  |
| kw-until | 3.7.2 / annex B | until | legal | passes | taken | takes / takes | right |  |
| kw-untyped | 3.7.2 / annex B | untyped | legal | passes | taken | takes / takes | right |  |
| kw-var | 3.7.2 / annex B | var | legal | passes | taken | takes / takes | right |  |
| kw-virtual | 3.7.2 / annex B | virtual | legal | passes | taken | takes / takes | right |  |
| kw-void | 3.7.2 / annex B | void | legal | passes | taken | takes / takes | right |  |
| kw-wait_order | 3.7.2 / annex B | wait_order | legal | passes | taken | takes / takes | right |  |
| kw-weak | 3.7.2 / annex B | weak | legal | passes | taken | takes / takes | right |  |
| kw-wildcard | 3.7.2 / annex B | wildcard | legal | passes | taken | takes / takes | right |  |
| kw-with | 3.7.2 / annex B | with | legal | passes | taken | takes / takes | right |  |
| kw-within | 3.7.2 / annex B | within | legal | passes | taken | takes / takes | right |  |
| wand | 4.6.2 | a wand with two assigns | legal | passes | taken | takes / refuses | right |  |
| wor | 4.6.2 | a wor with two assigns | legal | passes | taken | takes / refuses | right |  |
| wand-decl | 4.6.2 | an output wand | legal | passes | taken | takes / refuses | right |  |
| s-part-var | 5.2.1 | variable bounds | illegal | passes | taken | refuses / refuses | taken, nothing said | #11960 |
| s-scalar | 5.2.1 | a bit of a scalar | illegal | passes | taken | refuses / refuses | taken, nothing said | #11960 |
| s-scalar1 | 5.2.1 | bit 1 of a scalar | illegal | warning | taken | refuses / refuses | taken, with a warning | #11960 |
| s-concat | 5.1.14 | an unsized number in a join | illegal | passes | taken | refuses / takes | taken, nothing said | #11960 |
| s-concat0 | 5.1.14 | an unsized number first | illegal | passes | taken | refuses / takes | taken, nothing said | #11960 |
| s-dup | 4 | declared twice, two widths | illegal | warning | taken | refuses / refuses | taken, with a warning | #11960 |
| s-dupreg | 4 | a reg of an output wire | illegal | passes | taken | refuses / refuses | taken, nothing said | #11960 |
| s-none | 19.2 | a typing error under default_nettype none | illegal | warning | taken | refuses / refuses | taken, with a warning | #11958 |
| s-mixed | 12.3 | ports by position and name | illegal | passes | taken | refuses / refuses | taken, nothing said | #11959 |
| s-mixed2 | 12.3 | by name, then by position | illegal | warning | taken | refuses / refuses | taken, with a warning | #11959 |
| s-twice | 12.3.6 | a port given twice | illegal | passes | taken | refuses / refuses | taken, nothing said | #11959 |
| s-outreg | 12.3.9.2 | an output into a reg | illegal | passes | taken | refuses / takes | taken, nothing said | #11959 |
| s-genint | 12.4.1 | a generate loop with an integer | illegal | passes | taken | refuses / refuses | taken, nothing said | #11960 |
| s-fun-stmt | 10.4.3 | a function as a statement | illegal | passes | taken | refuses / takes | taken, nothing said | #11961 |
| s-fun-out | 10.4.4 | a function with an output | illegal | passes | refused | refuses / refuses | taken, nothing said | #11961 |
| s-fun-nba | 10.4.4 | <= in a function | illegal | passes | taken | refuses / takes | taken, nothing said | #11961 |
| s-fun-task | 10.4.4 | a task in a function | illegal | passes | taken | refuses / refuses | taken, nothing said | #11961 |
| s-fun-noin | 10.4.4 | a function with no input | illegal | passes | taken | refuses / takes | taken, nothing said | #11961 |
| s-memwhole | 4.9.3 | a memory copied | illegal | warning | taken | refuses / takes | taken, with a warning | #11960 |
| s-modtwice | 12.1 | a module twice | illegal | warning | taken | refuses / takes | taken, with a warning |  |
| s-comma | 9.7.4 | a list with commas and or | legal | passes | taken | takes / takes | right |  |
| fmt0 | 17.1.1.2 | %0 of each radix | legal | passes | – | takes / takes | wrong value | #11962 |
| fmtsd | 17.1.1.2 | %d of a narrow signed value | legal | passes | – | takes / takes | wrong value | #11962 |

## Reals

17 designs. illegal error in the simulation: 1; illegal right: 2; illegal taken, nothing said: 6; illegal taken, with a warning: 1; legal refused with a message: 1; legal right: 2; legal wrong value: 4.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | Icarus / Verilator | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| r-ops | 1364 4.2.1 | real arithmetic bits | legal | passes | – | takes / takes | wrong value | #11973 |
| r-int | 1364 4.8.1 | real to integer rounds away from zero | legal | passes | – | takes / takes | wrong value | #11973 |
| r-conv | 1364 17.8 | itor, bitstoreal | legal | passes | – | takes / takes | wrong value | #11973 |
| r-cmp | 1364 5.1 | comparisons and logic of reals | legal | passes | – | takes / takes | right |  |
| r-nan | IEEE 754 5.11 | NaN and infinity | legal | passes | – | takes / takes | wrong value | #11973 |
| r-fmt | 1364 17.1.1.2 | %e %f %g | legal | error | – | takes / takes | refused with a message | #10572 |
| r-math | 1364 17.11.2 | math functions | legal | warning | – | takes / takes | right |  |
| r-mod | 1364 5.1 | % of reals | illegal | passes | – | takes / takes | error in the simulation | #11973 |
| r-and | 1364 5.1 | & of reals | illegal | passes | – | refuses / takes | taken, nothing said | #11973 |
| r-shift | 1364 5.1 | << of a real | illegal | passes | – | refuses / takes | taken, nothing said | #11973 |
| r-concat | 1364 5.1.14 | a real in a concatenation | illegal | passes | – | refuses / refuses | taken, nothing said | #11973 |
| r-sel | 1364 5.2.1 | a bit of a real | illegal | passes | – | refuses / refuses | taken, nothing said | #11973 |
| r-caseeq | 1364 5.1 | === of reals | illegal | passes | – | refuses / takes | taken, nothing said | #11973 |
| r-edge | 1364 4.2 | posedge of a real | illegal | warning | – | refuses / refuses | taken, with a warning | #11973 |
| r-idx | 1364 5.2.1 | a real as an index | illegal | passes | – | refuses / refuses | taken, nothing said | #11973 |
| r-lit | 1364 3.5.2 | .5 has no digit before the point | illegal | error | – | refuses / refuses | right |  |
| r-lit2 | 1364 3.5.2 | 9. has no digit after the point | illegal | error | – | refuses / refuses | right |  |
