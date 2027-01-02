# Silinx and the standards that apply to it (2026-12-30)

How far Silinx agrees with the standards that apply to it, for #11957, on `main` at commit `7256b2f6db` (1 January 2027)
for the designs in VHDL, Verilog and SystemVerilog, and at `b1165b254a` (30 December) for the rest: what conforms,
what does not, what is refused with a clear message, and what is taken though it is illegal. The conformance audit of
18 December compared the product with its own specification; this one compares it with the rules others wrote.

**Method.** For each rule a small design of our own, one legal and, where the rule can be broken, one illegal. Each went
through Check Syntax, the simulation and the synthesis's front end (the flat Verilog given to Yosys), beside an independent
judge: GHDL 6.1.0, Icarus Verilog 13.0, Verilator 5.054, clang. Where two differ, the clause's rule decides, not the judge.

**What it does not cover.** No bitstream was made and nothing was run on a board, or with ISE by this
audit: XST 14.7's answers to 21 questions, run on 31 December, are in section 4. "A wrong circuit" below means that the flat Verilog is wrong. The interface was not seen on the
screen. One public test suite was run, VESTS.

Contents:

- [Sumário executivo](#sumário-executivo)
- [Executive summary](#executive-summary)
- [1. The standards and the result of each](#1-the-standards-and-the-result-of-each)
- [2. What does not conform](#2-what-does-not-conform)
- [3. Other by choice](#3-other-by-choice)
- [4. Who judged](#4-who-judged)
- [5. Proposals](#5-proposals)
- The matrices, a row for each design: [VHDL-93](2026-12-30-standards/vhdl-93.md),
  [VHDL-2008](2026-12-30-standards/vhdl-2008.md), [Verilog](2026-12-30-standards/verilog.md),
  [SystemVerilog](2026-12-30-standards/systemverilog.md)

---

## Sumário executivo

**Veredicto.** O que um aluno escreve bem, em geral funciona: a maior parte dos desenhos legais dá o resultado certo, e quase
todos os outros são recusados com uma mensagem. O ponto fraco é o contrário: **o Silinx aceita muito código ilegal sem dizer
nada**, e o aluno só descobre o erro quando leva o ficheiro para outra ferramenta.

| Linguagem | Desenhos | Legais certos | Legais com valor errado ou paragem | Legais recusados com mensagem | Ilegais recusados ou parados na simulação | Ilegais só com aviso | Ilegais aceites sem nada dito |
|---|---|---|---|---|---|---|---|
| VHDL-93 | 267 | 81 | 4 | 15 | 83 | 14 | 60 |
| VHDL-93, nomes iguais e sobrecarga | 62 | 47 | 0 | 8 | 1 | 0 | 6 |
| VHDL-93, subprogramas declarados antes, arrays, operadores, gamas | 134 | 71 | 44 | 14 | 4 | 0 | 1 |
| Verilog | 133 | 61 | 5 | 9 | 32 | 9 | 17 |
| VHDL-2008 | 50 | 22 | 1 | 16 | 7 | 1 | 3 |
| SystemVerilog | 52 | 21 | 0 | 8 | 12 | 1 | 10 |

Os 10 desenhos de VHDL-93 que faltam na soma são erros durante a execução, todos tratados como devem.

**Corrigidos desde 30 de dezembro,** na `main` de 1 de janeiro de 2027, a da tabela e das matrizes: o #11944, o #11964, o #11965, o
#11966, o #11989, o #12068 e o #12070. O #11990 e o #11991 dão agora um erro claro.
**Estão por corrigir o #12084 e o #12085.**

**1. Errado, e nada era dito.** O circuito saía errado e o aluno não sabia porquê; por corrigir, só o terceiro e o quarto:

- uma função ou um procedimento declarado e só depois definido, na mesma arquitetura ou no mesmo processo, fica vazio (#12068);
- `for i in bit loop` corre uma só vez, e uma tabela indexada por `bit` ou `std_logic` fica com um só elemento (#12070);
- uma função com o nome repetido, chamada com um subtipo de uma enumeração, é a errada (#12084);
- um subtipo de um tipo inteiro próprio, na outra direção, fica com os limites do tipo (#12085);
- um nome de estado igual em duas enumerações, em VHDL (#11944);
- uma função do desenho com o nome de uma do `numeric_std`, como um `to_integer` de `std_logic_vector`: passa a ser chamada para
  todos os tipos (#11989);
- em VHDL-2008, `v and en`, um vetor com um `std_logic`: só o bit 0 é mascarado (#11964);
- em VHDL-2008, um agregado com fatias, `z <= (v, h)` (#11965);
- em VHDL-2008, vetores de elementos sem dimensão, que ficam com um bit (#11966);
- menos comuns: funções que só diferem no tipo do resultado (#11990), ou uma de `bit` e outra de `std_logic` (#11991).

**2. Ilegal, mas aceite.** Os erros de aluno que mais convém apanhar: `:=` num sinal (#11946), um literal mais curto do que o vetor
(#11947), uma escolha repetida num `case` (#11948), um nome declarado duas vezes (#11949) e, em Verilog, um nome mal escrito
apesar de `` `default_nettype none `` (#11958).

**3. Legal, mas recusado.** Há sempre uma mensagem. Os mais prováveis: ler uma porta `buffer` (#11953), `q <= v ?= "01--"` em
VHDL-2008 (#11992), uma expressão num `port map` em VHDL-2008 (#11967) e as funções trigonométricas do `math_real` (#11975).

**O que está bem:** a aritmética do `numeric_std`, o compilador de C dos PIC16, o servidor MCP, os símbolos das portas lógicas, e o
HDL que o Silinx gera, com duas exceções pequenas (#11977, #11978).

**O que o XST respondeu:** de 21 casos, recusa 16 e aceita 5. Nos 16, um erro no Silinx segue a regra do projeto, que é o
comportamento do XST.

## Executive summary

What a student writes rightly mostly works: legal designs give the right result or are refused with a message. The weak side is
the other one: much illegal code is taken with nothing said, and the student meets the error in another tool. These gave a
wrong circuit in silence: #12084, #12085, #12068, #12070, #11944, #11989, #11964, #11965, #11966 and, less common, #11990 and #11991. The table above has the
counts. On 1 January 2027 `main` has them corrected, or refuses them with a clear error, all but #12084 and #12085.

## 1. The standards and the result of each

| Standard | Checked | Result |
|---|---|---|
| IEEE 1076-1993, 1164, 1076.3 (`numeric_std`), textio | 463 designs, GHDL; VESTS | Partly: #11944, #11946 to #11956, #11980, #11989 to #11991, #12068 to #12072, #12084 to #12089, #12091, #12140. `numeric_std`'s arithmetic, conversions, shifts and comparisons agree |
| IEEE 1076.2 (`math_real`) | 24 designs, GHDL | Partly: no trigonometric functions, #11975 |
| IEEE 1364-2005 | 245 designs, Icarus, Verilator | Partly: #11958 to #11963. What it refuses of the language was in #11144 |
| IEEE 1076-2008 | 53 designs, GHDL | Partly: #11964 to #11967, #11992 |
| IEEE 1800-2017 | 59 designs, Icarus, Verilator | Partly: #11968 to #11970, and #10398, #10573, #11322, #11326, #11355 |
| SVA, PSL | the specification read | Only the forms `docs/SPECIFICATION.md` lists; others are said. Not compared with a judge |
| IEEE 1800.2 (UVM) | no | Its own tests only |
| IEEE 754 | 21 Verilog and 11 VHDL designs; HLS's tests read | The arithmetic agrees; conversions do not, #11973. HLS's operations have tests on the edge values |
| ISO C99 | 96 programs, clang | The PIC16's compiler: nothing found. HLS: #11972 |
| VCD (IEEE 1364, 18) | one Verilog and one VHDL design, a strict reader and Icarus's file | Partly: #11974 |
| PNML (ISO/IEC 15909-2) | 21 files | What is written conforms, but the inhibitor's mark; what is read, partly: #11976 |
| Intel HEX, SDF (IEEE 1497) | the code read | Nothing found |
| JTAG (IEEE 1149.1) | the TMS sequences of `core/adept.js` followed on the state table | Conforms: five ones to Test-Logic-Reset, the moves to Shift-IR and Shift-DR, the last bit with TMS high |
| IEEE 91, IEC 60617-12 | the gates' shapes and qualifiers read | Conforms for the gates |
| I2C, SPI, UART | the bench's decoders, 589 checks on waveforms made by hand: UART's 24 frames at 97 %, 100 % and 103 % of the rate, SPI's four modes, I2C's repeated START and missing answers | UART and I2C conform; SPI, partly: #11993. The chips' and boards' own peripherals: their own tests only |
| WCAG 2.2 AA | the two themes' colours computed | Partly: #11979 |
| MCP | 16 messages sent to `silinx mcp` | Conforms. It answers a stray response with an error, which JSON-RPC does not ask, and takes a second `initialize` |
| Content-Security-Policy, language codes, SemVer | the policy's place, `lang`, the version read | Nothing found |

**The HDL that Silinx generates:** 948 files (the wizards' templates, the repository's drawings, the module wizard, HLS, the
translators on the examples and on 120 random designs), each in the languages it has, read by GHDL or by Icarus and Verilator.
Legal, but `!!(…)` in a translation (#11977) and characters that VHDL-93 has not in comments (#11978).

**VESTS**, a public suite of VHDL-93 tests by clause (GPL-2.0), was run on 31 December and again on 1 January, 3,203 files, beside GHDL where Silinx did not
say what the test expects. Nothing of it is in the repository.

| Its tests | Files | Silinx |
|---|---|---|
| legal | 1,623 | 818 pass; 624 refused with a message; 164 wrong, or not finished, where GHDL passes; 17 where GHDL does not pass either |
| illegal | 1,541 | 1,160 refused; 47 stop in the simulation; 334 taken, of which GHDL refuses 311 |

The wrong ones were read by their kinds, not one by one, and tried again in designs of our own: #12068 to #12072 and #12084 to
#12089 come from them, the last six from its 13 internal errors and 15 files at first not explained.
Against 16.1.0, run on the same files: 49 legal ones pass that did not, and 5 no longer do, 4 of which passed by accident. Some
are not faults: a test that waits longer than the run, or needs a file. The refusals are mostly of what a course does not use: files,
access types, configurations, attributes of one's own. The illegal ones taken were grouped by GHDL's message only (#11949).

## 2. What does not conform

**A wrong circuit or a wrong value, with nothing said**

Corrected since 30 December: #11944, #11964, #11965, #11966, #11989, #12068 and #12070; #11990 and #11991 are refused with a clear error.
Corrected after this commit, so the matrices still show it: #12088, on 1 January.

| Issue | What |
|---|---|
| #11944 | VHDL: a literal shared by two enumerations |
| #12068 | VHDL: a function or a procedure declared, then given its body, is empty |
| #12084 | VHDL: an overloaded function called with a subtype of an enumeration is the wrong one |
| #12085 | VHDL: a subtype of an own integer type, of the other direction, keeps the type's bounds |
| #12086 | VHDL, simulation: an aggregate as a target, given a string, an array or a record, stops |
| #12087 | VHDL, simulation: a slice of a string cannot be assigned |
| #12140 | VHDL, simulation: a string declared with other bounds, or an alias of one in the other direction, is numbered from 1 upwards |
| #12088 | VHDL: a character literal given to a function, a procedure, a generic or a port, `slv('A')`, is 0, in the circuit too |
| #12089 | VHDL, simulation: a process that repeats without a wait, and then waits, is said to loop forever |
| #12091 | VHDL: the names of the control characters, `LF`, `CR`, `NUL`, are not declared |
| #12070 | VHDL: a loop over `bit`, `std_logic` or `character` runs once, an array indexed by one has one element |
| #12071 | VHDL, simulation: the design's own resolution functions and `guarded` are ignored |
| #12069 | VHDL, simulation: arrays of integers or booleans, a real subtype's attributes, an own `abs` |
| #11989 | VHDL: a function of the design named as one of `numeric_std`'s is called for every type |
| #11990, #11991 | VHDL: functions told apart by their result's type, or one of a `bit` and one of a `std_logic` |
| #11964, #11965, #11966 | VHDL-2008: a vector with a `std_logic`, an aggregate of slices, unconstrained elements |
| #11954 | VHDL: `<` of vectors of different lengths compares numbers |
| #11955 | VHDL: `'pred` of a descending subtype |
| #11963 | Verilog: a static task's or function's variables, simulation only |
| #11962 | Verilog: `%0b`, and `%d` of a narrow signed value |
| #11968 | SystemVerilog: a name in two enumerations, which the language refuses |
| #11973 | A real given to a narrower register, `$realtobits`, simulation only |
| #11972 | HLS: a `case` inside a loop of its `switch`, C simulation only |
| #11974, #11976 | A real in a VCD; a legal PNML file read as another net |

**Illegal, and taken**

| Issue | What |
|---|---|
| #11789 | VHDL: a `case` that misses values; an error after the release, decided |
| #11946, #11947, #11948, #11949, #11950, #11951, #11956 | VHDL: `:=` on a signal, lengths, choices, declarations, misplaced statements, port maps, values outside a subtype |
| #11952 | VHDL-2008's constructs in a VHDL-93 file |
| #11958, #11959, #11960, #11961 | Verilog: undeclared names, port lists, part selects, functions |
| #11969 | SystemVerilog |
| #11972 | HLS's C |

**Legal, and refused with a message**

| Issue | What |
|---|---|
| #11953 | VHDL-93: a `buffer` port read inside its entity |
| #11951 | VHDL: a conversion on the port's side |
| #11187, #11975 | `is_x`, `to_01`; `math_real`'s trigonometry |
| #11992 | VHDL-2008: `?=` and the others given to a `std_logic` |
| #11967, #11970, #11144, #10572 | What VHDL-2008, SystemVerilog and Verilog have more |
| none yet | VHDL-93: access types, physical types of one's own, `'delayed`, `'simple_name`, a user's attribute read, a resolution function or an operator of one's own |

`to_integer` of a null vector stops the simulation with an internal error (#11980).

The matrices name the issue of each rule. A few rules are in none: they are rare, or Silinx already gives a warning.

## 3. Other by choice

These differ from the standard and are not counted as faults. I found no page of the user guide that says them.

- `'U'` and `'-'` are shown as `X` in the simulation.
- Two concurrent drivers of one `std_logic` are an error, as in the synthesis; the standard resolves them.
- `numeric_std` does not give its own warnings, "metavalue detected" and "vector truncated"; its values are right.
- The words VHDL-2008 reserves are not names in a VHDL-93 file.
- Some things in a VHDL file that are errors by the language have a warning, as two vectors of different lengths.

## 4. Who judged

Every VHDL design was judged by GHDL alone, the C programs by clang alone, and the VCD and PNML files by readers of our own, the VCD
beside Icarus's file. In Verilog and SystemVerilog two tools judged, and they agree but on these:

| Judged illegal by | Rules |
|---|---|
| Icarus alone; Verilator takes them | a size of 0; a whole memory assigned; a number with no size in a concatenation; a declaration in a block with no name; a function with no input, with an output, with `<=`, or called as a statement; an output into a `reg`; a module defined twice, or that holds itself; a part select against its direction; a `reg` given by an `assign`; `&`, `<<` and `===` of reals; a delay in an `always_comb`; an `always_ff` with no event; a variable with two drivers |
| Verilator alone; Icarus takes them | `++` and `+=` in a `.v` file; a `case` with two `default`s; an input assigned; a macro never defined |
| the clause alone; the tools take them | `%` of reals; `.*` in a `.v` file; a variable of two `always_comb` or two `always_ff`; in VHDL, `2 ** 2 ** 2`, `with … select` in a VHDL-93 process, a `case?` whose choices overlap |

The legal designs' values are those of the tool, but for the choices of section 3, for `1'bz ? z : z`, where the clause's table gives
Silinx's `x`, and for a class whose value Verilator confirms against Icarus. Icarus refuses nine SystemVerilog designs, whose values
are Verilator's. An entity with a generic type is legal by the clause; GHDL stops with an error of its own.

**XST 14.7's answers**, on a Spartan-3E, 31 December, one design for each question: they say nothing of forms near them.

| | Issues |
|---|---|
| Refused | #11946, #11947, #11948, #11951, #11952, #11956, #11958, #11959, #11961, #11977; of #11960, a part select in the wrong direction and a bit of a scalar |
| Taken | #11953, a `buffer` port, with an information; #11954, two lengths compared, with a warning and the language's value; of #11960, a number with no size in a concatenation, 32 bits; the designs of #11944 and #11975, with nothing said |

## 5. Proposals

1. **First, the wrong circuits of the summary's first group.** A refusal with a message would already end the silence.
2. **Then the mistakes of a first course:** #11946, #11947, #11948, #11949 and #11958. XST refuses the forms
   that were asked of it, so an error there follows the project's reference.
3. **A page of the user guide** saying what is and is not supported of each language, with the choices of section 3. Today
   only SystemVerilog has one.
4. **VESTS again, by hand,** before a release that changes the VHDL front end: it takes seconds. Not a periodic test: it does not
   change, and what it teaches is kept in designs of our own.
5. **433 of these designs are proposed as a test of the repository** in PR 11987, with 263 that Silinx does
   wrong, each marked with its issue.
   They hold what Silinx does rightly today; each correction adds its own.
