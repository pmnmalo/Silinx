In detail:

- **VHDL: a function declared for two state types that share a name (#12047)**, `q <= nxt(idle)`, is the one that gives the type wanted. The first declared
  was called, with no message.
- **VHDL: a function declared for two vector types and given a literal (#12047)**, `"010"`, `b & b`, `(b, b)`, is an error where Silinx would call another
  than VHDL does, that names both: it was a wrong value with no message.
- **VHDL: a function given an aggregate by such state names (#12067)**, or an `&` of vectors where an array of them is wanted, is the one VHDL calls.
