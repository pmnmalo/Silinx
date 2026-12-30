# VHDL-93: the matrix of the standards' check

Part of [the report of 2026-12-30](../2026-12-30-standards-audit.md) (#11957): a row for each design, at commit
`7256b2f6db`. "Synthesis" is its front end; –: not asked (a design with waits). No issue: the rule is in none.

## VHDL-93: IEEE 1076-1993, std_logic_1164, numeric_std, textio

267 designs. illegal error in the simulation: 3; illegal right: 80; illegal taken, nothing said: 60; illegal taken, with a warning: 14; legal refused with a message: 15; legal right: 81; legal stops in the simulation: 1; legal wrong value: 3; runtime right: 10.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| lex-case | 13.3.1 | identifiers do not depend on case | legal | passes | taken | takes | right |  |
| lex-ext | 13.3.2 | extended identifiers, case kept | legal | passes | – | takes | right |  |
| lex-2us | 13.3.1 | two underscores together | illegal | error | refused | refuses | right |  |
| lex-endus | 13.3.1 | an identifier ending in an underscore | illegal | error | refused | refuses | right |  |
| lex-us | 13.3.1 | an identifier starting with an underscore | illegal | error | refused | refuses | right |  |
| lex-digit | 13.3.1 | an identifier starting with a digit | illegal | error | refused | refuses | right |  |
| lex-res | 13.9 | a reserved word as a name | illegal | error | refused | refuses | right |  |
| lex-res-shift | 13.9 | sll as a name, reserved since 1993 | illegal | error | refused | refuses | right |  |
| lex-based | 13.4.2 | based literals with underscores and an exponent | legal | passes | taken | takes | right |  |
| lex-based-digit | 13.4.2 | a digit beyond the base | illegal | error | refused | refuses | right |  |
| lex-base-17 | 13.4.2 | a base over 16 | illegal | error | refused | refuses | right |  |
| lex-int-negexp | 13.4.1 | an integer literal with a negative exponent | illegal | error | refused | refuses | right |  |
| lex-bitstr | 13.7 | bit string literals of three bases | legal | passes | taken | takes | right |  |
| lex-bitstr-size | 13.7 | a bit string with a size, VHDL-2008 only | illegal | passes | taken | refuses | taken, nothing said | #11952 |
| lex-blockcomment | 13.8 | a block comment, VHDL-2008 only | illegal | passes | taken | refuses | taken, nothing said | #11952 |
| lex-str-line | 13.6 | a string literal over two lines | illegal | error | refused | refuses | right |  |
| lex-str-quote | 13.6 | a quote doubled in a string | legal | passes | taken | takes | right |  |
| att-prefix | 6.6 | an attribute of an expression | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| lex-2008-res | 13.9 | process(all), VHDL-2008 only | illegal | passes | taken | refuses | taken, nothing said | #11952 |
| lex-2008-name | 13.9 | names reserved only since VHDL-2008 | legal | error | refused | takes | refused with a message; by design: the words of VHDL-2008 are kept | #11952 |
| ent-end-name | 1.1 | the name after end differs | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| arch-end-name | 1.2 | the architecture's name after end differs | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| port-out-read | 1.1.1.2 | an out port read, VHDL-93 | illegal | error | taken | refuses | right |  |
| port-buffer-read | 1.1.1.2 | a buffer port read | legal | error | taken | takes | refused with a message | #11953 |
| port-in-assigned | 1.1.1.2 | an in port assigned | illegal | error | refused | refuses | right |  |
| port-dup | 10.3 | two ports of one name | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| decl-dup | 10.3 | two signals of one name | illegal | warning | taken | refuses | taken, with a warning | #11949 |
| decl-port-dup | 10.3 | a signal with a port's name | illegal | error | refused | refuses | right |  |
| ent-undeclared | 10.3 | a name not declared | illegal | error | refused | refuses | right |  |
| arch-noent | 1.2 | an architecture of no entity | illegal | error | refused | refuses | right |  |
| conf-decl | 1.3 | a configuration chooses the architecture | legal | passes | – | takes | right |  |
| sub-default | 2.1.1 | a default parameter and a call by name | legal | passes | taken | takes | right |  |
| sub-overload | 2.3 | overloading by the arguments' types | legal | passes | taken | takes | right |  |
| sub-overload-ret | 2.3 | overloading by the result's type | legal | error | refused | takes | refused with a message | #11990 |
| sub-op | 2.3.1 | an operator of the design's own | legal | error | refused | takes | refused with a message |  |
| sub-rec | 2.2 | a recursive function | legal | passes | taken | takes | right |  |
| sub-proc-modes | 2.1.1 | a procedure with in, inout and out parameters | legal | passes | taken | takes | right |  |
| sub-proc-sig | 2.1.1.2 | a procedure with a signal parameter that waits | legal | passes | – | takes | right |  |
| sub-func-assign-in | 2.1.1 | a function that assigns its parameter | illegal | passes | taken | refuses | taken, nothing said | #11950 |
| sub-func-noret | 2.1 | a function whose return has no value | illegal | passes | taken | refuses | taken, nothing said | #11950 |
| sub-proc-retval | 8.12 | a procedure that returns a value | illegal | passes | taken | refuses | taken, nothing said | #11950 |
| sub-func-wait | 8.1 | a wait in a function | illegal | passes | – | refuses | taken, nothing said | #11950 |
| sub-func-out | 2.1.1 | a function with an out parameter | illegal | passes | taken | refuses | taken, nothing said | #11950 |
| sub-out-read | 2.1.1.1 | an out parameter read, VHDL-93 | illegal | passes | taken | refuses | taken, nothing said | #11950 |
| sub-pure-sig | 2.2 | a pure function that reads a signal not its own | illegal | warning | taken | refuses | taken, with a warning | #11950 |
| sub-impure-sig | 2.2 | an impure function that reads a signal | legal | passes | taken | takes | right |  |
| sub-pure-impure | 2.2 | a pure function that calls an impure one | illegal | warning | taken | refuses | taken, with a warning | #11950 |
| sub-func-var-signalassign | 2.2 | a function with no body | illegal | error | refused | refuses | right |  |
| sub-dup-assoc | 4.3.2.2 | a parameter given twice | illegal | error | refused | refuses | right |  |
| sub-pos-after-named | 4.3.2.2 | a positional argument after a named one | illegal | passes | taken | refuses | taken, nothing said | #11950 |
| sub-const-actual | 2.1.1.1 | a constant given to an out parameter | illegal | error | refused | refuses | right |  |
| sub-expr-actual | 2.1.1.1 | an expression given to an inout parameter | illegal | error | refused | refuses | right |  |
| sub-sig-actual | 2.1.1.2 | a variable given to a signal parameter | illegal | passes | taken | refuses | taken, nothing said | #11950 |
| pkg-body | 2.5 | a package, its body, a deferred constant | legal | passes | – | takes | right |  |
| pkg-nobody | 2.5 | a package function never given a body | illegal | passes | – | refuses | error in the simulation | #11949 |
| pkg-deferred | 4.3.1.1 | a deferred constant never given its value | illegal | error | – | refuses | right |  |
| pkg-stmt | 2.5 | a function body in a package declaration | illegal | passes | – | refuses | taken, nothing said | #11949 |
| pkg-notused | 10.4 | a package's name with no use clause | illegal | error | – | refuses | right |  |
| lib-missing | 11.2 | std_logic with no library clause | illegal | error | taken | refuses | right |  |
| lib-context2 | 11.3 | a use clause does not reach the next entity | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| typ-enum | 3.1.1 | an enumeration and its attributes | legal | passes | taken | takes | right |  |
| typ-enum-dup | 3.1.1 | an enumeration with a literal twice | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| typ-enum-overload | 3.1.1 | one literal in two enumerations | legal | passes | taken | takes | right |  |
| typ-int | 3.1.2 | an integer type of its own | legal | passes | taken | takes | right |  |
| typ-int-mix | 3.1.2 | two integer types added | illegal | error | refused | refuses | right |  |
| typ-subtype | 4.2 | a subtype and its base type mixed | legal | passes | taken | takes | right |  |
| typ-range-static | 4.2 | a constant outside its subtype | illegal | passes | taken | takes | taken, nothing said | #11956 |
| typ-natural-neg | 4.2 | a natural given -1 | illegal | passes | taken | takes | taken, nothing said | #11956 |
| typ-phys | 3.1.3 | time values and their units | legal | passes | taken | takes | right |  |
| typ-phys-own | 3.1.3 | a physical type of its own | legal | error | refused | takes | refused with a message |  |
| typ-real | 3.1.4 | reals | legal | passes | taken | takes | right |  |
| typ-real-int | 7.2.4 | a real and an integer added | illegal | error | refused | refuses | right |  |
| typ-arr | 3.2.1 | arrays: their attributes, both directions | legal | passes | taken | takes | right |  |
| typ-arr2 | 3.2.1 | an array of two dimensions | legal | passes | taken | takes | right |  |
| typ-arrarr | 3.2.1 | an array of arrays | legal | passes | taken | takes | right |  |
| typ-arr-enum | 3.2.1 | an array indexed by an enumeration | legal | passes | taken | takes | right |  |
| typ-arr-idx | 6.4 | a constant index out of range | illegal | error | refused | takes | right |  |
| typ-arr-idxtype | 6.4 | an index of another type | illegal | error | refused | refuses | right |  |
| typ-arr-dims | 6.4 | one index for two dimensions | illegal | passes | refused | refuses | taken, nothing said | #11949 |
| typ-unc-sig | 3.2.1.1 | an unconstrained signal | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| typ-unc-const | 3.2.1.1 | a constant whose value gives its bounds | legal | passes | taken | takes | right |  |
| typ-unc-var | 3.2.1.1 | an unconstrained variable | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| typ-nested-unc | 3.2.1 | an array of unconstrained elements, VHDL-2008 only | illegal | passes | taken | refuses | taken, nothing said | #11952 |
| typ-rec | 3.2.2 | a record | legal | passes | – | takes | right |  |
| typ-rec-nofield | 6.3 | a field a record has not | illegal | error | refused | refuses | right |  |
| typ-rec-dup | 3.2.2 | a record with a field twice | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| typ-access | 3.3 | an access type, new and deallocate | legal | error | refused | takes | refused with a message |  |
| typ-access-sig | 4.3.1.2 | a signal of an access type | illegal | error | refused | refuses | right |  |
| typ-conv | 7.3.5 | a conversion between array types closely related | legal | passes | taken | takes | right |  |
| typ-conv-no | 7.3.5 | a conversion of an integer to a vector | illegal | error | refused | refuses | right |  |
| typ-conv-slvint | 7.3.5 | a vector converted to an integer | illegal | error | refused | refuses | right |  |
| dec-const-assign | 8.5 | a constant assigned | illegal | error | refused | refuses | right |  |
| dec-const-noval | 4.3.1.1 | a constant with no value, outside a package | illegal | error | refused | refuses | right |  |
| dec-var-arch | 4.3.1.3 | a variable not shared in an architecture | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| dec-shared | 4.3.1.3 | a shared variable, VHDL-93 | legal | passes | taken | takes | right |  |
| dec-sig-proc | 4.3.1.2 | a signal declared in a process | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| dec-sig-varassign | 8.5 | := on a signal | illegal | passes | taken | refuses | taken, nothing said | #11946 |
| dec-var-sigassign | 8.4 | <= on a variable | illegal | warning | taken | refuses | taken, with a warning | #11946 |
| dec-alias | 4.3.3 | aliases of a slice, their own numbering | legal | passes | – | takes | right |  |
| dec-attr | 4.4 | an attribute of the user's | legal | error | refused | takes | refused with a message |  |
| dec-attr-undecl | 5.1 | an attribute never declared | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| dec-attr-class | 5.1 | an attribute given to an object of another class | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| dec-comp-undecl | 9.6 | an instance of a component never declared | illegal | error | refused | refuses | right |  |
| dec-use-before | 10.3 | a name used before its declaration | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| dec-init | 4.3.1.2 | the first value of a scalar: its type's left one | legal | passes | taken | takes | right; U is shown as X, by choice |  |
| exp-mixed | 7.1 | and with or, no brackets | illegal | error | refused | refuses | right |  |
| exp-nand3 | 7.1 | nand chained | illegal | error | refused | refuses | right |  |
| exp-and3 | 7.1 | and chained, xnor chained | legal | passes | taken | takes | right |  |
| exp-rel-chain | 7.1 | two relations chained | illegal | error | refused | refuses | right |  |
| exp-shift-chain | 7.1 | two shifts chained | illegal | error | refused | refuses | right |  |
| exp-pow-chain | 7.1 | two powers chained | illegal | error | refused | takes | right |  |
| exp-minus-minus | 7.1 | a sign after an operator | illegal | error | refused | refuses | right |  |
| exp-plus-minus | 7.1 | a - after a + | illegal | error | refused | refuses | right |  |
| exp-sign-prec | 7.2.6 | the sign takes less than ** and mod | legal | passes | taken | takes | right |  |
| exp-not-prec | 7.2.6 | not of a relation with no brackets | illegal | error | refused | refuses | right |  |
| exp-short | 7.2 | and, or, nand and nor of booleans work out the right side only if needed | legal | passes | taken | takes | right |  |
| exp-shift | 7.2.3 | the six shifts of a bit_vector | legal | passes | taken | takes | right |  |
| exp-shift-slv | 7.2.3 | sll of a std_logic_vector, VHDL-93 | illegal | error | taken | refuses | right |  |
| exp-concat | 7.2.4 | the & of vectors and elements | legal | passes | taken | takes | right |  |
| exp-order | 7.2.2 | arrays compared from the left | legal | passes | taken | takes | wrong value | #11954 |
| exp-eqlen | 7.2.2 | arrays of different lengths are never equal | legal | passes | taken | takes | right |  |
| exp-div0 | 7.2.5 | the quotient cuts towards zero, rem takes the sign of the left | legal | passes | taken | takes | right |  |
| exp-div-zero | 7.2.5 | a constant divided by zero | illegal | error | refused | takes | right |  |
| exp-real | 7.2.5 | powers and quotients of reals | legal | passes | taken | takes | right |  |
| exp-pow-negint | 7.2.6 | an integer to a negative power | illegal | passes | taken | takes | taken, nothing said | #11956 |
| exp-real-pow | 7.2.6 | a real as the power | illegal | error | refused | refuses | right |  |
| exp-agg | 7.3.2 | aggregates: by position, name, range and others | legal | passes | taken | takes | right |  |
| exp-agg-choice | 7.3.2 | an aggregate's choices joined with | legal | passes | taken | takes | right |  |
| exp-agg-miss | 7.3.2 | an aggregate that leaves an element out | illegal | passes | taken | refuses | taken, nothing said | #11947 |
| exp-agg-twice | 7.3.2 | an aggregate that gives an element twice | illegal | error | refused | refuses | right |  |
| exp-agg-mixed | 7.3.2.2 | an array aggregate that mixes position and name | illegal | passes | taken | refuses | taken, nothing said | #11948 |
| exp-agg-others-first | 7.3.2 | others not the last choice | illegal | passes | taken | refuses | taken, nothing said | #11948 |
| exp-agg-others-unc | 7.3.2.2 | others where no bounds are known | illegal | error | refused | refuses | right |  |
| exp-agg-others-op | 7.3.2.2 | others as an operand | illegal | passes | taken | refuses | taken, nothing said |  |
| exp-agg-slice | 7.3.2 | a slice as an element, VHDL-2008 only | illegal | error | taken | refuses | right |  |
| exp-agg-target | 8.4 | an aggregate as the target | legal | passes | – | takes | right |  |
| exp-agg-target-slice | 8.4 | an aggregate of slices as the target, VHDL-2008 only | illegal | passes | taken | refuses | taken, nothing said | #11952 |
| exp-slice-dir | 6.5 | a slice against its direction | illegal | error | refused | refuses | right |  |
| exp-slice-out | 6.5 | a slice outside its vector | illegal | error | refused | takes | right |  |
| exp-len | 8.4.1 | a vector of another length assigned | illegal | warning | taken | takes | taken, with a warning | #11947 |
| exp-len-lit | 8.4.1 | a literal of another length assigned | illegal | passes | taken | refuses | taken, nothing said | #11947 |
| exp-cond | 8.7 | a std_logic as a condition | illegal | error | taken | refuses | right |  |
| exp-char-str | 7.3.1 | a character given to a vector | illegal | error | refused | refuses | right |  |
| exp-str-char | 7.3.1 | a string given to a std_logic | illegal | error | refused | refuses | right |  |
| exp-bad-char | 7.3.1 | a character std_logic has not | illegal | error | refused | refuses | right |  |
| exp-bit-slv | 7.2 | a bit given to a std_logic | illegal | error | refused | refuses | right |  |
| exp-un-slv | 7.2 | an unsigned given to a std_logic_vector | illegal | error | refused | refuses | right |  |
| exp-uncond-op | 7.2.4 | + of std_logic_vectors with numeric_std | illegal | error | refused | refuses | right |  |
| exp-match | 7.2 | ?=, VHDL-2008 only | illegal | error | refused | refuses | right |  |
| exp-red | 7.2 | a reduction, VHDL-2008 only | illegal | error | taken | refuses | right |  |
| exp-mixlogic | 7.2.1 | and of a vector and a std_logic, VHDL-2008 only | illegal | error | taken | refuses | right |  |
| exp-qual | 7.3.4 | a qualified expression | legal | passes | taken | takes | right |  |
| att-sig | 14.1 | event, last_value, last_event, stable, active | legal | warning | – | takes | right |  |
| att-delayed | 14.1 | delayed | legal | error | – | takes | refused with a message |  |
| att-value | 14.1 | value of a string | legal | passes | taken | takes | right |  |
| att-range | 14.1 | range, reverse_range, ascending | legal | passes | taken | takes | right |  |
| att-scalar | 14.1 | leftof, rightof, pred, on a descending type | legal | passes | taken | takes | wrong value | #11955 |
| att-succ-last | 14.1 | the successor of the last value | illegal | passes | taken | takes | taken, nothing said; an error of the simulation in GHDL | #11956 |
| att-unknown | 14.1 | an attribute that does not exist | illegal | error | refused | refuses | right |  |
| att-toimage | 14.1 | image of a value, VHDL-2019 only | illegal | error | refused | refuses | right |  |
| att-image-arr | 14.1 | image of an array type | illegal | passes | taken | refuses | taken, nothing said |  |
| att-path | 14.1 | simple_name | legal | error | refused | takes | refused with a message |  |
| seq-case | 8.8 | a case with ranges and | legal | passes | taken | takes | right |  |
| seq-case-miss | 8.8 | a case that misses a value | illegal | passes | taken | refuses | taken, nothing said | #11789 |
| seq-case-slv | 8.8 | a case of a std_logic_vector with no others | illegal | passes | taken | refuses | taken, nothing said | #11789 |
| seq-case-twice | 8.8 | a case with a choice twice | illegal | passes | taken | refuses | taken, nothing said | #11948 |
| seq-case-overlap | 8.8 | a case whose ranges overlap | illegal | passes | taken | refuses | taken, nothing said | #11948 |
| seq-case-others | 8.8 | others not the last choice of a case | illegal | passes | taken | refuses | taken, nothing said | #11948 |
| seq-case-var | 8.8 | a choice that is not static | illegal | error | refused | refuses | right |  |
| seq-case-conc | 8.8 | a case of a concatenation with no subtype | illegal | warning | taken | refuses | taken, with a warning |  |
| seq-case-len | 8.8 | a choice of another length | illegal | passes | taken | refuses | taken, nothing said | #11947 |
| seq-case-real | 8.8 | a case of a real | illegal | passes | taken | refuses | taken, nothing said | #11948 |
| seq-casex | 8.8 | case?, VHDL-2008 only | illegal | passes | taken | refuses | taken, nothing said | #11952 |
| seq-loops | 8.9 | loops: exit, next, labels | legal | passes | refused | takes | right |  |
| seq-loop-null | 8.9 | a loop with a null range | legal | passes | taken | takes | right |  |
| seq-loop-assign | 8.9 | a for loop's index assigned | illegal | passes | taken | refuses | taken, nothing said | #11950 |
| seq-loop-hide | 8.9 | a for loop's index hides a variable | legal | passes | taken | takes | right |  |
| seq-loop-out | 8.9 | a for loop's index read after the loop | illegal | error | refused | refuses | right |  |
| seq-exit-out | 8.11 | exit outside a loop | illegal | passes | refused | refuses | error in the simulation | #11950 |
| seq-next-label | 8.10 | next of a label of no loop | illegal | passes | refused | refuses | error in the simulation | #11950 |
| seq-elseif | 8.7 | else if with one end if | illegal | error | refused | refuses | right |  |
| seq-elseif2 | 8.7 | elseif for elsif | illegal | error | refused | refuses | right |  |
| seq-wait | 8.1 | wait on, until, for | legal | passes | – | takes | right |  |
| seq-wait-sens | 8.1 | a wait in a process with a sensitivity list | illegal | passes | – | refuses | taken, nothing said | #11950 |
| seq-wait-proc-sens | 8.1 | a procedure that waits, called in such a process | illegal | passes | – | refuses | taken, nothing said | #11950 |
| seq-inertial | 8.4 | inertial, transport, reject | legal | passes | – | takes | right |  |
| seq-wave-order | 8.4.1 | a waveform whose times do not grow | illegal | passes | taken | refuses | taken, nothing said | #11950 |
| seq-last | 8.4.1 | the last assignment of a process holds | legal | passes | – | takes | right |  |
| seq-var-now | 8.5 | a variable changes at once | legal | passes | taken | takes | right |  |
| seq-assert | 8.2 | assert, its default message and levels | legal | passes | taken | takes | right |  |
| seq-assert-def | 8.2 | an assert with no message | legal | passes | taken | takes | right |  |
| seq-cond-sig | 8.4 | when … else in a process, VHDL-2008 only | illegal | passes | taken | refuses | taken, nothing said | #11952 |
| seq-sel-sig | 8.4 | with … select in a process, VHDL-2008 only | illegal | passes | taken | takes | taken, nothing said | #11952 |
| seq-null-missing | 8.13 | an empty branch is legal, a missing ; is not | illegal | error | refused | refuses | right |  |
| seq-empty-if | 8.7 | branches with no statement | legal | passes | taken | takes | right |  |
| con-when | 9.5.1 | when … else | legal | passes | – | takes | right |  |
| con-select | 9.5.2 | with … select | legal | passes | – | takes | right |  |
| con-select-miss | 9.5.2 | with … select that misses values | illegal | warning | taken | refuses | taken, with a warning | #11789 |
| con-if | 9 | an if outside a process | illegal | error | refused | refuses | right |  |
| con-var | 9 | a := outside a process | illegal | error | refused | refuses | right |  |
| con-gen | 9.7 | for and if generate | legal | passes | – | takes | right |  |
| con-gen-label | 9.7 | a generate with no label | illegal | passes | taken | refuses | taken, nothing said | #11950 |
| con-gen-else | 9.7 | if … else generate, VHDL-2008 only | illegal | passes | taken | refuses | taken, nothing said | #11952 |
| con-gen-dyn | 9.7 | a generate whose condition is a signal | illegal | error | refused | refuses | right |  |
| con-label-dup | 10.3 | one label twice | illegal | error | refused | refuses | right |  |
| ins-entity | 9.6 | an entity instantiated directly, by name and by position | legal | passes | – | takes | right |  |
| ins-in-open | 1.1.1.2 | an input with no default left open | illegal | warning | taken | refuses | taken, with a warning | #11951 |
| ins-in-missing | 1.1.1.2 | an input with no default not named | illegal | warning | taken | refuses | taken, with a warning | #11951 |
| ins-out-open | 1.1.1.2 | an output left open | legal | passes | taken | takes | right |  |
| ins-noport | 4.3.2.2 | a port the entity has not | illegal | error | refused | refuses | right |  |
| ins-twice | 4.3.2.2 | a port given twice | illegal | passes | taken | refuses | taken, nothing said | #11951 |
| ins-many | 4.3.2.2 | more ports than the entity has | illegal | error | refused | refuses | right |  |
| ins-type | 4.3.2.2 | a port of another type | illegal | error | refused | refuses | right |  |
| ins-expr | 1.1.1.2 | an expression as an input, VHDL-2008 only | illegal | error | refused | refuses | right |  |
| ins-literal | 1.1.1.2 | a constant as an input | legal | passes | – | takes | right |  |
| ins-out-literal | 1.1.1.2 | a constant as an output | illegal | warning | taken | refuses | taken, with a warning | #11951 |
| ins-nolabel | 9.6 | an instance with no label | illegal | passes | taken | refuses | taken, nothing said | #11950 |
| ins-generic-none | 1.1.1.1 | a generic with no value | illegal | error | refused | refuses | right |  |
| ins-semi | 9.6 | a ; between generic map and port map | illegal | error | refused | refuses | right |  |
| ins-conv | 4.3.2.2 | a conversion in a port map | legal | error | – | takes | refused with a message | #11951 |
| drv-resolved | 2.4 | two drivers of a std_logic | legal | passes | – | takes | right |  |
| drv-unres | 4.3.1.2 | two drivers of a bit | illegal | warning | taken | takes | taken, with a warning; a warning |  |
| drv-ulogic | 4.3.1.2 | two drivers of a std_ulogic | illegal | warning | taken | takes | taken, with a warning; a warning |  |
| drv-table | 1164 | the resolution function on each pair | legal | error | – | takes | refused with a message; two concurrent drivers of a std_logic: as XST |  |
| drv-own-res | 2.4 | a resolution function of the user's | legal | error | – | takes | refused with a message |  |
| blk-guard | 9.1 | a guarded block | legal | warning | – | takes | right |  |
| 1164-ops | 1164 | the logic operators' tables | legal | passes | taken | takes | right; U is shown as X, by choice |  |
| 1164-xnor | 1164 | xnor of std_logic_vectors | legal | passes | taken | takes | right |  |
| 1164-conv | 1164 | to_x01, to_bitvector, to_stdlogicvector, is_x | legal | error | refused | takes | refused with a message | #11187 |
| 1164-x01z | 1164 | to_x01z and to_ux01 | legal | error | refused | takes | refused with a message | #11187 |
| 1164-edge | 1164 | rising_edge is no edge from X or U | legal | warning | – | takes | right |  |
| 1164-len | 1164 | and of vectors of different lengths | illegal | passes | taken | takes | taken, nothing said | #11947 |
| ns-add | 1076.3 | + and - take the longer length, and wrap | legal | passes | taken | takes | right |  |
| ns-mul | 1076.3 | * has both lengths added, by an integer twice its own | legal | passes | taken | takes | right |  |
| ns-div | 1076.3 | /, rem and mod with both signs | legal | passes | taken | takes | right |  |
| ns-neg | 1076.3 | the unary - and abs of the most negative value | legal | passes | taken | takes | right |  |
| ns-resize | 1076.3 | resize extends and cuts, keeping the sign | legal | passes | taken | takes | right |  |
| ns-conv | 1076.3 | to_integer, to_unsigned, to_signed | legal | passes | taken | takes | right |  |
| ns-trunc | 1076.3 | to_unsigned and to_signed of too big a value: a warning, cut | legal | passes | taken | takes | right; without numeric_std's warning |  |
| ns-shift | 1076.3 | shift_left, shift_right, rotate_left, rotate_right | legal | passes | taken | takes | right |  |
| ns-sll | 1076.3 | sll, srl, rol, ror of unsigned and signed | legal | passes | taken | takes | right |  |
| ns-cmp | 1076.3 | comparisons by value, different lengths | legal | passes | taken | takes | right |  |
| ns-match | 1076.3 | std_match | legal | passes | taken | takes | right |  |
| ns-x | 1076.3 | unknown bits: X all over, false, 0 | legal | passes | taken | takes | right; without numeric_std's warnings |  |
| ns-null | 1076.3 | to_integer of a null vector: a warning, and 0 | legal | passes | taken | takes | stops in the simulation | #11980 |
| ns-null-resize | 1076.3 | resize to no bits | legal | passes | taken | takes | right |  |
| ns-result-range | 1076.3 | a result's bounds are length - 1 downto 0 | legal | passes | taken | takes | right; the bounds of the result of a vector (0 to n) are not the package's; its bits are right |  |
| ns-un-sig | 1076.3 | an unsigned and a signed added | illegal | error | refused | refuses | right |  |
| ns-neg-int | 1076.3 | an unsigned and a negative integer | illegal | passes | taken | takes | taken, nothing said |  |
| ns-un-minus | 1076.3 | the unary - of an unsigned | illegal | error | refused | refuses | right |  |
| ns-mul-len | 1076.3 | a product given to its operand's length | illegal | warning | taken | takes | taken, with a warning | #11947 |
| ns-carry-len | 1076.3 | a sum given to one bit more | illegal | warning | taken | takes | taken, with a warning | #11947 |
| ns-add-bit | 1076.3 | an unsigned and a std_logic added, VHDL-2008 only | illegal | error | taken | refuses | right |  |
| ns-toslv | 1076.3 | to_01 of nothing: too few arguments | illegal | error | refused | refuses | right |  |
| ns-to01 | 1076.3 | to_01 | legal | passes | taken | takes | wrong value | #11187 |
| run-range | 4.2 | a variable outside its range as it runs | run time | passes | taken | takes | right |  |
| run-index | 6.4 | an index outside its array as it runs | run time | passes | taken | takes | right |  |
| run-div | 7.2.5 | a division by zero as it runs | run time | passes | taken | takes | right |  |
| run-len | 8.4.1 | lengths that differ as it runs | run time | error | – | takes | right |  |
| run-noret | 8.12 | a function that ends with no return | run time | passes | taken | takes | right |  |
| run-null | 6.3 | a null access read | run time | error | refused | takes | right |  |
| run-overflow | 3.1.2 | an integer beyond 32 bits | run time | passes | taken | takes | right; a warning, as GHDL |  |
| run-sigrange | 4.2 | a signal outside its range as it runs | run time | passes | – | takes | right |  |
| run-delta | 12.6.4 | a loop that never lets the time move | run time | warning | taken | takes | right |  |
| run-value | 14.1 | value of what is no number | run time | error | refused | takes | right |  |
| tio-write | 14.3 | textio: write a line | legal | passes | – | takes | right |  |
| tio-read | 14.3 | textio: read from a line | legal | error | – | takes | refused with a message |  |

## Overloading, hidden names and shared literals

49 designs. illegal right: 1; illegal taken, nothing said: 6; legal refused with a message: 6; legal right: 36.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| ovl-arg-int-bool | 2.3 | functions of an integer and of a boolean | legal | passes | taken | takes | right |  |
| ovl-arg-vec | 2.3 | functions of an unsigned, a signed and a std_logic_vector | legal | passes | taken | takes | right |  |
| ovl-arg-bit-sl | 2.3 | functions of a bit and of a std_logic | legal | error | refused | takes | refused with a message | #11991 |
| ovl-lit-only-one | 2.3 | a character literal only one type has chooses the function | legal | error | refused | takes | refused with a message | #11991 |
| ovl-arg-count | 2.3 | functions of one and of two parameters | legal | passes | taken | takes | right |  |
| ovl-arg-name | 2.3 | functions chosen by the parameters' names | legal | passes | taken | takes | right |  |
| ovl-default | 2.3 | a parameter with a default beside another type | legal | passes | taken | takes | right |  |
| ovl-ret-int-vec | 2.3 | functions chosen by the result's type | legal | error | refused | takes | refused with a message | #11990 |
| ovl-ret-bool-sl | 2.3 | a boolean's and a std_logic's result, in an if and an assignment | legal | error | refused | takes | refused with a message | #11990 |
| ovl-ret-enum | 2.3 | results of two enumerations | legal | error | refused | takes | refused with a message | #11990 |
| ovl-proc | 2.3 | procedures of two types | legal | passes | taken | takes | right |  |
| ovl-proc-out | 2.3 | procedures chosen by an out parameter's type | legal | passes | taken | takes | right |  |
| ovl-enum-arg | 2.3 | functions of two enumerations | legal | passes | taken | takes | right |  |
| ovl-enum-shared-arg | 2.3, 10.5 | functions of two enumerations with one literal, qualified | legal | passes | taken | takes | right |  |
| ovl-enum-ctx | 10.5 | a shared literal compared, passed and returned | legal | passes | – | takes | right |  |
| ovl-record | 2.3 | functions of two records | legal | passes | taken | takes | right |  |
| ovl-op-own | 2.3.1 | an operator for a type of its own | legal | error | refused | takes | refused with a message |  |
| ovl-ambig | 2.3, 10.5 | a call two functions fit, with nothing to choose | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| ovl-none | 2.3 | a call no function fits | illegal | error | refused | refuses | right |  |
| ovl-same | 10.3 | two functions of the same profile | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| hid-var-sig | 10.3 | a process's variable hides the signal | legal | passes | taken | takes | right |  |
| hid-const-func | 10.3 | a function's constant hides the architecture's | legal | passes | taken | takes | right |  |
| hid-param | 10.3 | a parameter hides a signal | legal | passes | – | takes | right |  |
| hid-enum-var | 10.3 | a variable hides an enumeration's literal | legal | passes | taken | takes | right |  |
| hid-type | 10.3 | a process's type hides the architecture's | legal | passes | taken | takes | right |  |
| hid-type-lit | 10.3 | a process's enumeration hides literals of the architecture's | legal | passes | – | takes | right |  |
| hid-sub | 10.3 | a process's function hides the architecture's | legal | passes | taken | takes | right |  |
| hid-sub-ovl | 10.3 | an inner function of another type leaves the outer one seen | legal | passes | taken | takes | right |  |
| hid-loop-sig | 8.9 | a loop's index hides a signal | legal | passes | taken | takes | right |  |
| hid-block | 10.3 | a block's signal hides the architecture's | legal | passes | – | takes | right |  |
| hid-gen | 9.7, 10.3 | a generate's parameter hides a signal | legal | passes | – | takes | right |  |
| hid-own-std | 10.3 | a function of the design named as numeric_std's | legal | passes | taken | takes | right |  |
| hid-own-ovl | 10.3 | a function of the design named as numeric_std's, of another type | legal | passes | taken | takes | right |  |
| use-two-const | 10.4 | a constant two packages have, both used | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| use-two-func | 10.4 | a function of one profile two packages have, both used | illegal | passes | taken | refuses | taken, nothing said | #11949 |
| use-two-func-ovl | 10.4 | functions of two packages, told apart by type | legal | passes | taken | takes | right |  |
| use-two-sel | 10.4, 6.3 | names two packages have, selected | legal | passes | taken | takes | right |  |
| use-local-hides | 10.4 | the architecture's constant beside a used one | legal | passes | taken | takes | right |  |
| use-enum-two | 10.4, 10.5 | a literal that two packages' types share, in their contexts | legal | passes | – | takes | right |  |
| use-enum-local | 10.3, 10.5 | a literal of a package's type and of the architecture's | legal | passes | – | takes | right |  |
| use-enum-sel | 10.3, 10.4 | = of a type whose package is not used | illegal | passes | – | refuses | taken, nothing said | #11949 |
| use-one-name | 10.4 | one name made visible | legal | passes | taken | takes | right |  |
| use-type-only | 10.4 | a type made visible, its literals not | illegal | passes | – | refuses | taken, nothing said | #11949 |
| chr-own | 3.1.1, 10.5 | a type of the design with '0', '1', 'Z' in another order | legal | passes | – | takes | right |  |
| chr-own-cmp | 3.1.1, 10.5 | the same, compared and in a case | legal | passes | – | takes | right |  |
| chr-own-vec | 3.2.1, 7.3.1 | a string literal of an array of such a type | legal | passes | – | takes | right |  |
| chr-char | 3.1.1 | character's '0' beside std_logic's | legal | passes | – | takes | right |  |
| chr-bitvec | 7.3.1 | one string literal given to bit_vector, std_logic_vector and string | legal | passes | – | takes | right |  |
| chr-own-01 | 3.1.1, 10.5 | a type ('1', '0'), its literals turned | legal | passes | – | takes | right |  |

## Functions named as numeric_std's

12 designs. legal refused with a message: 2; legal right: 10.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| own-toint | 2.3, 10.3 | a to_integer of std_logic_vector beside numeric_std's | legal | passes | – | takes | right |  |
| own-toint-u | 2.3, 10.3 | the same, only unsigned given | legal | passes | – | takes | right |  |
| own-toint-s | 2.3, 10.3 | the same, only signed given | legal | passes | – | takes | right |  |
| own-toint-v | 2.3, 10.3 | the same, only its own type given | legal | passes | – | takes | right |  |
| own-toint-pkg | 2.3, 10.4 | the same in a package | legal | passes | – | takes | right |  |
| own-tounsigned | 2.3, 10.3 | a to_unsigned of a std_logic_vector | legal | passes | – | takes | right |  |
| own-resize | 2.3, 10.3 | a resize of std_logic_vectors | legal | passes | – | takes | right |  |
| own-shift | 2.3, 10.3 | a shift_right of std_logic_vectors | legal | passes | – | takes | right |  |
| own-tobit | 2.3, 10.3 | a to_bit of a boolean | legal | passes | – | takes | right |  |
| own-edge | 2.3, 10.3 | a rising_edge of a bit | legal | error | – | takes | refused with a message |  |
| own-max | 2.3, 10.3 | a function of a name numeric_std does not have, of two types | legal | passes | – | takes | right |  |
| ret-lengths | 2.3, 10.3 | to_v of one argument, a std_logic_vector or an unsigned by context | legal | error | – | takes | refused with a message | #11990 |

## Subprograms declared first, arrays, slices, operators

31 designs. legal refused with a message: 2; legal right: 23; legal stops in the simulation: 1; legal wrong value: 5.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| sbd-func | 2.1, 2.2 | a function declared, then its body, in an architecture | legal | passes | – | takes | right |  |
| sbd-proc | 2.1, 2.2 | a procedure declared, then its body, in an architecture | legal | passes | – | takes | right |  |
| sbd-func-proc | 2.1, 2.2 | the same in a process | legal | passes | – | takes | right |  |
| sbd-mutual | 2.2 | two functions that call each other, one declared first | legal | passes | – | takes | right |  |
| cat-int | 7.2.4 | arrays of integers joined | legal | passes | – | takes | right |  |
| cat-int-el | 7.2.4 | an integer joined to an array of integers, a shift register | legal | passes | – | takes | right |  |
| cat-bool | 7.2.4 | arrays of booleans joined | legal | passes | – | takes | right |  |
| cat-slv-arr | 7.2.4 | an array of std_logic_vectors shifted by joining | legal | passes | – | takes | right |  |
| cat-slv-sig | 7.2.4 | the same, a signal of a constrained array type | legal | passes | – | takes | right |  |
| cat-int-sig | 7.2.4 | a signal, an array of integers, shifted by joining | legal | passes | – | takes | right |  |
| cat-rec | 7.2.4 | arrays of records joined | legal | passes | – | takes | right |  |
| log-boolarr | 7.2.1 | and, or, not, xor of arrays of booleans | legal | passes | – | takes | stops in the simulation | #12069 |
| eq-intarr | 7.2.2 | arrays of integers compared | legal | passes | – | takes | right |  |
| eq-intarr-agg | 7.2.2 | an array of integers compared with an aggregate | legal | passes | – | takes | wrong value | #11216 |
| eq-boolarr | 7.2.2 | an array of booleans compared with an aggregate | legal | passes | – | takes | wrong value | #11216 |
| sl-intarr | 6.5 | a slice of an array of integers, read and written | legal | passes | – | takes | right |  |
| sl-enum | 6.5 | a slice whose index is an enumeration | legal | passes | – | takes | right |  |
| sl-rec | 6.5 | a slice of a record's array | legal | passes | – | takes | right |  |
| sl-idx | 6.4 | an element of a slice | legal | passes | – | takes | right |  |
| time-real | 7.2.6 | a time multiplied and divided | legal | passes | – | takes | right; the smallest unit is ps, as the resolution |  |
| time-pos | 3.1.3, 14.1 | 'pos and 'val of a time | legal | passes | – | takes | right; the smallest unit is ps, as the resolution |  |
| rel-real | 14.1 | real'high and real'low | legal | passes | – | takes | wrong value | #12069 |
| real-sub | 14.1 | attributes of a real subtype | legal | passes | – | takes | wrong value | #12069 |
| own-unary | 2.3.1 | an own unary operator | legal | passes | – | takes | wrong value | #12069 |
| own-unary-minus | 2.3.1 | an own unary minus of an enumeration | legal | error | – | takes | refused with a message |  |
| own-binary-call | 2.3.1 | an own operator called by its name in quotes | legal | error | – | takes | refused with a message |  |
| agg-2d | 7.3.2.2 | an aggregate of a two-dimensional array | legal | passes | – | takes | right |  |
| conv-arr | 7.3.5 | an array type converted to one alike | legal | passes | – | takes | right |  |
| loop-real-null | 8.9 | a loop over a type's range and a null range | legal | passes | – | takes | right |  |
| null-after | 8.4.1 | a waveform given again before it is over | legal | passes | – | takes | right |  |
| alias-idx | 4.3.3 | an alias with another index range | legal | passes | – | takes | right |  |

## Ranges of types, resolution

17 designs. legal refused with a message: 1; legal right: 15; legal wrong value: 1.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| loop-bit | 8.9 | a loop over the values of bit | legal | passes | – | takes | right |  |
| loop-bit-val | 8.9 | a loop over bit, its values used | legal | passes | – | takes | right |  |
| loop-bool | 8.9 | a loop over the values of boolean | legal | passes | – | takes | right |  |
| loop-sl | 8.9 | a loop over the values of std_logic | legal | passes | – | takes | right |  |
| loop-sl-rng | 8.9 | a loop over '0' to '1' of std_logic | legal | passes | – | takes | right |  |
| loop-bit-two | 8.9 | two loops over bit, all the combinations of two inputs | legal | passes | – | takes | right |  |
| loop-enum | 8.9 | a loop over an own enumeration | legal | passes | – | takes | right |  |
| loop-int-sub | 8.9 | a loop over an integer subtype | legal | passes | – | takes | right |  |
| loop-char-rng | 8.9 | a loop over characters | legal | passes | – | takes | right |  |
| arr-idx-bit | 3.2.1 | an array indexed by bit | legal | passes | – | takes | right |  |
| arr-idx-bool | 3.2.1 | an array indexed by boolean | legal | passes | – | takes | right |  |
| arr-idx-sl | 3.2.1 | a truth table indexed by std_logic | legal | passes | – | takes | right |  |
| res-body-after | 4.2 | a resolution function whose body comes after its subtype | legal | passes | – | takes | right |  |
| res-body-before | 4.2 | a resolution function with its body before the subtype | legal | passes | – | takes | right |  |
| own-bv-2d | 3.2.1 | a two-dimensional type of the design named as a predefined one | legal | error | – | takes | refused with a message |  |
| own-2d | 3.2.1 | the same with a name of its own | legal | passes | – | takes | right |  |
| grd-bus | 4.3.1.2, 9.5 | a guarded assignment to a bus | legal | warning | – | takes | wrong value | #12071 |

## The same, in circuits and with two drivers

6 designs. legal right: 3; legal wrong value: 3.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| res-after-two | 4.2 | two drivers, the resolution function's body after its subtype | legal | passes | – | takes | wrong value | #12071 |
| res-before-two | 4.2 | two drivers, its body before the subtype | legal | passes | – | takes | wrong value | #12071 |
| grd-implicit | 9.5 | a guarded assignment by a signal named guard | legal | passes | – | takes | wrong value | #12071 |
| attr-pos-bit | 14.1 | 'pos, 'high and 'low of bit and std_logic | legal | passes | – | takes | right |  |
| loop-bit-syn | 8.9 | a loop over bit, in a circuit | legal | passes | – | takes | right |  |
| arr-idx-syn | 3.2.1 | a constant table indexed by bit, in a circuit | legal | passes | – | takes | right |  |

## What a test bench has

12 designs. legal refused with a message: 6; legal right: 6.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| str-range | 14.1 | 'range of a string | legal | passes | – | takes | right |  |
| str-range-proc | 14.1 | 'range of a string parameter | legal | error | – | takes | refused with a message | #12072 |
| time-unit | 3.1.3 | a unit alone is one of it | legal | error | – | takes | refused with a message | #12072 |
| var-now | 8.10 | a variable that starts at now | legal | error | – | takes | refused with a message | #12072 |
| sev-loop | 14.2 | a variable of type severity_level | legal | error | – | takes | refused with a message | #12072 |
| rel-bv | 7.2.2 | bit_vectors of two lengths compared | legal | passes | – | takes | right |  |
| sig-real | 8.4 | a signal of type real and one of time | legal | passes | – | takes | right |  |
| arr-real | 3.2.1 | arrays of real and of time | legal | passes | – | takes | right |  |
| rec-real | 3.2.2 | a record with a real and a time | legal | passes | – | takes | right |  |
| agg-tgt | 8.4 | an aggregate of elements as the target | legal | passes | – | takes | right |  |
| arr2-chain | 6.4 | a two-dimensional array inside a record | legal | error | – | takes | refused with a message | #12072 |
| attr-active | 14.1 | 'active and 'quiet | legal | error | – | takes | refused with a message | #12072 |

## Aggregates, records, strings, subtypes

25 designs. legal refused with a message: 1; legal right: 4; legal stops in the simulation: 11; legal wrong value: 9.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| agt-str | 8.5 | two characters given a string | legal | passes | – | takes | stops in the simulation | #12086 |
| agt-str-sig | 8.4 | two signals of characters given a string | legal | passes | – | takes | stops in the simulation | #12086 |
| agt-int | 8.5 | two integers given an array | legal | passes | – | takes | stops in the simulation | #12086 |
| agt-rec | 8.4 | an aggregate given a record of several types | legal | passes | – | takes | stops in the simulation | #12086 |
| agt-rec-var | 8.5 | an aggregate given a variable that is a record | legal | passes | – | takes | stops in the simulation | #12086 |
| agt-vecs | 8.4 | an aggregate of vectors given an array of vectors | legal | passes | – | takes | stops in the simulation | #12086 |
| agt-swap | 8.5 | two variables changed with each other by an aggregate | legal | passes | – | takes | stops in the simulation | #12086 |
| eq-rec-char | 7.2.2 | a record of characters compared with an aggregate | legal | passes | – | takes | stops in the simulation | #11216 |
| eq-rec-int | 7.2.2 | a record of integers compared with an aggregate | legal | passes | – | takes | wrong value | #11216 |
| eq-rec-mix | 7.2.2 | a record of a std_logic, a vector and an integer compared with an aggregate | legal | passes | – | takes | wrong value | #11216 |
| eq-rec-enum | 7.2.2 | a record with an enumeration compared with an aggregate | legal | passes | – | takes | wrong value | #11216 |
| eq-rec-rec | 7.2.2 | two records compared | legal | passes | – | takes | right |  |
| eq-char-arr | 7.2.2 | a string compared with an aggregate of characters | legal | passes | – | takes | stops in the simulation | #11216 |
| eq-slv-table | 7.2.2 | a table of vectors compared with an aggregate | legal | passes | – | takes | wrong value | #11216 |
| eq-enum-arr | 7.2.2 | an array of an enumeration compared with an aggregate | legal | passes | – | takes | wrong value | #11216 |
| ali-str-down | 4.3.3 | an alias of a string in the other direction | legal | passes | – | takes | wrong value | #12140 |
| ali-str | 4.3.3 | an alias of a string and one of a character | legal | passes | – | takes | right |  |
| ali-slv-dir | 4.3.3 | an alias of a std_logic_vector in the other direction | legal | passes | – | takes | right |  |
| sub-down | 14.1 | the bounds of a descending subtype | legal | passes | – | takes | wrong value | #12085 |
| str-sl-cat | 8.5 | a slice of a string given two slices joined | legal | passes | – | takes | stops in the simulation | #12087 |
| str-sl | 8.5 | a slice of a string given a string | legal | passes | – | takes | stops in the simulation | #12087 |
| fun-str | 2.1 | a function of a string that gives a string | legal | passes | – | takes | wrong value | #12088 |
| sen-idx | 8.1 | a process sensitive to three signals, each a bit of a vector | legal | passes | – | takes | right |  |
| ovl-sig-sub | 2.3 | functions told apart by signals of a subtype and of bit | legal | passes | – | takes | wrong value | #12084 |
| usr-units | 3.1.3 | an own physical type | legal | error | – | takes | refused with a message |  |

## The same, in circuits

8 designs. legal right: 3; legal stops in the simulation: 1; legal wrong value: 4.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| eq-rec-syn | 7.2.2 | a record compared with an aggregate, in a circuit | legal | passes | – | takes | wrong value | #11216 |
| eq-tab-syn | 7.2.2 | a table compared with an aggregate, in a circuit | legal | passes | – | takes | wrong value | #11216 |
| agt-syn | 8.4 | an aggregate of vectors given a table, in a circuit | legal | passes | – | takes | stops in the simulation | #12086 |
| sub-syn | 14.1 | the bounds of a subtype of another direction, in a circuit | legal | passes | – | takes | wrong value | #12085 |
| ovl-sub-syn | 2.3 | a function of an enumeration, called with its subtype, in a circuit | legal | passes | – | takes | right |  |
| ovl-sub-bit | 2.3 | the same with bit declared last | legal | passes | – | takes | wrong value | #12084 |
| ovl-full-syn | 2.3 | the same with the enumeration itself | legal | passes | – | takes | right |  |
| sub-range-syn | 3.1 | a signal of a subtype of an own integer type, in a circuit | legal | passes | – | takes | right |  |

## Characters, processes that repeat

2 designs. legal stops in the simulation: 2.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| ch-fun | 2.1 | a function of a character that gives a character | legal | passes | – | takes | stops in the simulation | #12088 |
| proc-16 | 9.2 | a process that repeats 16 times with no wait, then waits | legal | passes | – | takes | stops in the simulation | #12089 |

## Overloading by a subtype

7 designs. legal refused with a message: 1; legal right: 3; legal stops in the simulation: 1; legal wrong value: 2.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| ovl-sub-enum | 2.3 | two functions of two enumerations, called with a subtype of the first | legal | passes | – | takes | wrong value | #12084 |
| ovl-sub-int | 2.3 | functions of integer and boolean, called with natural and a subtype | legal | passes | – | takes | right |  |
| ovl-sub-var | 2.3 | the first with variables | legal | passes | – | takes | wrong value | #12084 |
| ch-fun-sig | 2.1 | a function that turns a number into a character | legal | passes | – | takes | right |  |
| ch-fun-case | 2.1 | the same with a case | legal | passes | – | takes | right |  |
| proc-2 | 9.2 | a process that repeats once with no wait | legal | passes | – | takes | stops in the simulation | #12089 |
| rec-ret-eq | 7.2.2 | a record from a function compared with an aggregate, named choices | legal | error | – | takes | refused with a message | #11216 |

## not of arrays, a sum to an aggregate

4 designs. legal right: 1; legal stops in the simulation: 3.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| not-char-idx | 7.2.1 | not of an array of bits indexed by characters | legal | passes | – | takes | stops in the simulation | #12069 |
| not-bool | 7.2.1 | not of an array of booleans, compared | legal | passes | – | takes | stops in the simulation | #12069 |
| not-neg-idx | 7.2.1 | not of an array of bits of a negative range | legal | passes | – | takes | stops in the simulation | #12069 |
| agt-carry | 8.4 | a carry and a sum given a sum | legal | passes | – | takes | right |  |

## Overloading by an enumeration, each form of argument

10 designs. legal right: 9; legal wrong value: 1.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| ovl-arg-z | 2.3 | an overloaded function given z: signal z : e := w; | legal | passes | – | takes | right |  |
| ovl-arg-zc | 2.3 | an overloaded function given z: constant z : e := w; | legal | passes | – | takes | right |  |
| ovl-arg-q | 2.3 | an overloaded function given e'(z): signal z : s := w; | legal | passes | – | takes | wrong value | #12084 |
| ovl-arg-ql | 2.3 | an overloaded function given e'(w): signal z : e; | legal | passes | – | takes | right |  |
| ovl-arg-qe | 2.3 | an overloaded function given e'(z): signal z : e := w; | legal | passes | – | takes | right |  |
| ovl-arg-fn | 2.3 | an overloaded function given k: function k return e is begin return w; end; | legal | passes | – | takes | right |  |
| ovl-arg-arr | 2.3 | an overloaded function given z(1): type ea is array (0 to 1) of e; signal z : ea := (q, w); | legal | passes | – | takes | right |  |
| ovl-arg-rec | 2.3 | an overloaded function given z.m: type er is record m : e; end record; signal z : er := (m => w); | legal | passes | – | takes | right |  |
| ovl-arg-succ | 2.3 | an overloaded function given e'succ(z): signal z : e := q; | legal | passes | – | takes | right |  |
| ctl-val | 14.2 | a line's end by its number | legal | passes | – | takes | right |  |

## Control characters

3 designs. legal refused with a message: 3.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| ctl-cat | 14.2 | a line's end joined to a string | legal | error | – | takes | refused with a message | #12091 |
| ctl-agg | 14.2 | a string filled with nul | legal | error | – | takes | refused with a message | #12091 |
| ctl-std | 14.2 | the names by standard | legal | error | – | takes | refused with a message | #12091 |

## Subprograms declared first, and others

9 designs. illegal right: 4; illegal taken, nothing said: 1; legal right: 4.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| decl-tb | 2.2 | a majority function declared, then its body | legal | passes | – | takes | right |  |
| decl-pkgbody | 2.2 | the same inside a package body | legal | passes | – | takes | right |  |
| decl-proc-sig | 2.2 | a procedure with signal parameters, declared, then its body | legal | passes | – | takes | right |  |
| aggeq-slv | 7.2.2 | a std_logic_vector compared with aggregates | legal | passes | – | takes | right |  |
| out-read | 1.1.1 | an out port read | illegal | error | taken | refuses | right |  |
| sl-dir | 6.5 | a slice in the other direction | illegal | error | refused | refuses | right |  |
| sub-nobody | 2.2 | a function declared, no body, called | illegal | error | refused | refuses | right |  |
| port-in-assign | 8.4 | an in port assigned | illegal | error | refused | refuses | right |  |
| cmp-proc | 9.2 | a component declared in a process | illegal | passes | taken | refuses | taken, nothing said | #11949 |

## The same, written with a loop

1 designs. legal right: 1.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| own-toint-loop | 2.3, 10.3 | a to_integer of std_logic_vector written with a loop, beside numeric_std's | legal | passes | – | takes | right |  |

## Reals and math_real

11 designs. illegal error in the simulation: 1; illegal right: 5; illegal taken, nothing said: 2; legal refused with a message: 1; legal right: 2.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| hr-ops | 3.1.4 | real arithmetic | legal | passes | – | takes | right |  |
| hr-math | 1076.2 | math_real | legal | error | – | takes | refused with a message | #11975 |
| hr-uniform | 1076.2 | uniform's sequence | legal | passes | – | takes | right |  |
| hr-mixed | 7.2.4 | real + integer | illegal | error | refused | refuses | right |  |
| hr-intass | 4.3 | an integer literal to a real | illegal | error | refused | refuses | right |  |
| hr-mod | 7.2.6 | mod of reals | illegal | error | refused | refuses | right |  |
| hr-powreal | 7.2.7 | a real exponent without math_real | illegal | error | refused | refuses | right |  |
| hr-negexp | 7.2.7 | an integer to a negative power | illegal | passes | – | takes | taken, nothing said | #11973 |
| hr-neglit | 13.4.1 | an integer literal with a negative exponent | illegal | error | refused | refuses | right |  |
| hr-range | 3.1.4 | out of a real subtype | illegal | passes | – | takes | taken, nothing said | #11973 |
| hr-div0 | 7.2.6 | integer division by zero | illegal | passes | – | takes | error in the simulation |  |

## More reals

24 designs. illegal error in the simulation: 1; illegal taken, nothing said: 2; legal refused with a message: 10; legal right: 11.

| Design | Clause | Rule or feature | | Check Syntax | Synthesis | GHDL | Silinx | Issue |
|---|---|---|---|---|---|---|---|---|
| k-int | 3.1.2 | an integer subtype at run time | illegal | passes | – | takes | error in the simulation |  |
| k-real | 3.1.4 | a real subtype, static | illegal | passes | taken | takes | taken, nothing said | #11973 |
| k-neg | 7.2.7 | what 2 ** -1 gives | illegal | passes | – | takes | taken, nothing said | #11973 |
| k-mathlist | 1076.2 | uses | legal | passes | – | takes | right |  |
| m-sin | 1076.2 | sin | legal | error | – | takes | refused with a message | #11975 |
| m-cos | 1076.2 | cos | legal | error | – | takes | refused with a message | #11975 |
| m-tan | 1076.2 | tan | legal | error | – | takes | refused with a message | #11975 |
| m-arcsin | 1076.2 | arcsin | legal | error | – | takes | refused with a message | #11975 |
| m-arccos | 1076.2 | arccos | legal | error | – | takes | refused with a message | #11975 |
| m-arctan | 1076.2 | arctan | legal | error | – | takes | refused with a message | #11975 |
| m-sinh | 1076.2 | sinh | legal | error | – | takes | refused with a message | #11975 |
| m-cosh | 1076.2 | cosh | legal | error | – | takes | refused with a message | #11975 |
| m-tanh | 1076.2 | tanh | legal | error | – | takes | refused with a message | #11975 |
| m-exp | 1076.2 | exp | legal | passes | – | takes | right |  |
| m-log | 1076.2 | log | legal | passes | – | takes | right |  |
| m-log2 | 1076.2 | log2 | legal | passes | – | takes | right |  |
| m-log10 | 1076.2 | log10 | legal | passes | – | takes | right |  |
| m-sqrt | 1076.2 | sqrt | legal | passes | – | takes | right |  |
| m-cbrt | 1076.2 | cbrt | legal | error | – | takes | refused with a message | #11975 |
| m-ceil | 1076.2 | ceil | legal | passes | – | takes | right |  |
| m-floor | 1076.2 | floor | legal | passes | – | takes | right |  |
| m-round | 1076.2 | round | legal | passes | – | takes | right |  |
| m-trunc | 1076.2 | trunc | legal | passes | – | takes | right |  |
| m-sign | 1076.2 | sign | legal | passes | – | takes | right |  |
