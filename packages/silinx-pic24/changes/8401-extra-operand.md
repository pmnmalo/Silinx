In detail:

- **The assembler refuses an operand too many, as xc16-as does (#8401):** an instruction given more operands than its
  form reads (`cp w1, w2, w3`, `bset w1, #4, w3`, `mov w2, w3, w4`, `cp0 w1, w2`, `nop w1`) was built with the extra one
  ignored: it is now an error, `one operand too many, its form takes 2 (xc16-as refuses it)`; `lsr.b` / `sl.b` / `asr.b`
  with three operands (a word's form only) too. Every form of every-form.s with one more operand checked against xc16-as
  2.10's verdicts.
