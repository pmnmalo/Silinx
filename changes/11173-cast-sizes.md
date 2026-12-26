In short:

- SystemVerilog: a cast's size may be a parameter or an expression: `P'(a + b)`, `(P+1)'(a)`.

In detail:

- **SystemVerilog's casts (#11173):** to a size that a constant expression gives, a parameter's name or one in brackets, `P'(…)`, `(P+1)'(…)`; to a type named through its package, `pk::t'(…)`; and to `integer`, `time`, `logic` and `reg`. They were refused.
