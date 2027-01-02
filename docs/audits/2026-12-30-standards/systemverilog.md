# SystemVerilog: the matrix of the standards' check

Part of [the report of 2026-12-30](../2026-12-30-standards-audit.md) (#11957): a row for each design, at commit
`7256b2f6db`. "Synthesis" is its front end; –: not asked (a design with waits). No issue: the rule is in none.

## SystemVerilog: IEEE 1800-2017

52 designs. illegal error in the simulation: 1; illegal right: 11; illegal taken, nothing said: 10; illegal taken, with a warning: 1; legal refused with a message: 8; legal right: 21.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | Icarus / Verilator | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| types2 | 6.11 | the integer types: sizes, signs, first values | legal | passes | – | takes / takes | right |  |
| fill | 5.7.1 | '0, '1, 'x and 'z | legal | passes | – | takes / takes | right |  |
| enum | 6.19 | enumerations | legal | passes | – | takes / takes | right |  |
| enum-int | 6.19.3 | an integer given to an enumeration | illegal | passes | – | refuses / refuses | taken, nothing said | #11969 |
| enum-other | 6.19.3 | a value of another enumeration | illegal | passes | – | refuses / refuses | taken, nothing said | #11969 |
| enum-dupname | 6.19 | one name in two enumerations of a scope | illegal | passes | – | refuses / refuses | taken, nothing said | #11968 |
| enum-dupval | 6.19 | one value given twice | illegal | passes | – | refuses / refuses | taken, nothing said | #11355 |
| struct | 7.2 | packed and unpacked structures | legal | passes | – | refuses / takes | right |  |
| union | 7.3 | a packed union | legal | passes | – | takes / takes | right |  |
| parr | 7.4 | packed and unpacked arrays | legal | passes | – | refuses / takes | right |  |
| comb | 9.2.2 | always_comb, always_ff, always_latch | legal | warning | – | takes / takes | right |  |
| comb-two | 9.2.2.2 | a variable of an always_comb written elsewhere | illegal | error | refused | takes / takes | right |  |
| ff-two | 9.2.2.4 | a variable of an always_ff written in another | illegal | error | refused | takes / takes | right |  |
| comb-delay | 9.2.2.2 | a delay in an always_comb | illegal | passes | – | refuses / takes | taken, nothing said | #11969 |
| ff-noevent | 9.2.2.4 | an always_ff with no event | illegal | passes | refused | refuses / takes | error in the simulation | #11969 |
| var-two | 6.5 | a variable with two assigns | illegal | error | refused | refuses / takes | right |  |
| var-both | 6.5 | a variable with an assign and a block | illegal | error | refused | refuses / takes | right |  |
| var-assign | 6.5 | a variable with one assign | legal | passes | taken | takes / takes | right |  |
| ops | 11.4 | ++, +=, inside, ==?, ->, <-> | legal | error | – | refuses / takes | refused with a message | #11970 |
| cast | 6.24 | casts | legal | passes | – | takes / takes | right |  |
| unique | 12.4 | unique, priority, unique0 | legal | passes | – | refuses / takes | right |  |
| case-inside | 12.5.4 | case … inside | legal | passes | – | refuses / takes | right |  |
| loops | 12.7 | for with its own variable, do while, break, continue | legal | passes | – | takes / takes | right |  |
| fun | 13.4 | return, void, defaults, output | legal | passes | – | refuses / takes | right |  |
| pkg | 26 | a package, imported and by name | legal | passes | – | takes / takes | right |  |
| pkg-noimport | 26.3 | a package's name with no import | illegal | error | – | refuses / refuses | right |  |
| iface | 25 | an interface with modports | legal | warning | – | refuses / takes | right |  |
| iface-dir | 25.5 | a modport's input written | illegal | error | – | refuses / refuses | right |  |
| dotstar | 23.3.2 | .* and .name | legal | passes | – | takes / takes | right |  |
| dotstar-none | 23.3.2.4 | .* with a name that does not exist | illegal | warning | – | refuses / refuses | taken, with a warning | #11969 |
| queue | 7.10 | queues, dynamic and associative arrays | legal | passes | – | refuses / takes | right |  |
| string | 6.16 | strings | legal | passes | – | refuses / takes | right |  |
| class | 8 | classes, inheritance, virtual | legal | passes | – | takes / takes | right; Silinx right, Icarus wrong |  |
| assert-imm | 16.3 | an immediate assertion | legal | passes | – | takes / takes | right |  |
| assert-conc | 16.14 | a concurrent assertion | legal | error | – | refuses / takes | refused with a message | #11970 |
| var | 6.8 | var | legal | error | – | takes / takes | refused with a message | #11322 |
| shortreal | 6.12 | shortreal | legal | error | – | takes / takes | refused with a message | #10573 |
| typeparam | 6.20.3 | a type parameter | legal | error | – | takes / takes | refused with a message | #11970 |
| for-multi | 12.7.1 | a for of two variables | legal | error | – | refuses / takes | refused with a message | #11326 |
| arr-lp | 6.20.2 | an array parameter | legal | error | – | refuses / takes | refused with a message | #10398 |
| stream | 11.4.14 | streaming | legal | passes | – | refuses / takes | right |  |
| gen-uni | 11.4.13 | final, $error, $fatal levels | legal | error | – | takes / takes | refused with a message | #11970 |
| ansi-dup | 23.2.2.1 | a port declared again | illegal | passes | taken | refuses / refuses | taken, nothing said | #11969 |
| const-wr | 6.20.6 | a const written | illegal | passes | – | refuses / refuses | taken, nothing said | #11969 |
| in-wr | 23.3.3 | an input variable written | illegal | error | refused | refuses / refuses | right |  |
| struct-nofield | 7.2 | a member a structure has not | illegal | error | – | refuses / refuses | right |  |
| void-value | 13.4.1 | the value of a void function | illegal | error | – | refuses / refuses | right |  |
| break-out | 12.8 | break outside a loop | illegal | passes | – | refuses / refuses | taken, nothing said | #11969 |
| unp-size | 10.10 | an unpacked array pattern of another size | illegal | error | – | refuses / refuses | right |  |
| unp-copy | 7.6 | unpacked arrays of different sizes | illegal | passes | – | refuses / refuses | taken, nothing said | #11969 |
| import-miss | 26.3 | an import of what a package has not | illegal | passes | – | refuses / refuses | taken, nothing said | #11969 |
| endlabel | 23.2.1 | another name after endmodule | illegal | error | refused | refuses / refuses | right |  |
