In detail:

- **SystemVerilog for Accellera's UVM (#8665 part 2i):** time literals, `10ns`, `1.5us`, `2s`, in the module's time
  unit, as values and delays; `C #(T)::type_id::create()` and `C #(T)::inst.q`; class qualifiers in any order
  (`virtual protected function`); a name alone after a class's type parameter is one too (`#(type S, V = v #(S))`);
  an element's fields and methods after its indexes, `m[a][b].state`. Tests: lang-verilog-sv-time, lang-verilog-sv-class.
- **An associative array of associative arrays (#9032):** `m[a][b] = v` stopped the run with an internal error and
  `m[a][b].exists(k)` was a parse error; both work, as do methods that change an element, `w[a].push_back(x)`. Tests:
  lang-verilog-sv-assoc.
- **`return f(x);` in a `begin … end` block (#9031)** was read as a module instance ("expected 'end' but found
  'return'"). Tests: lang-verilog-sv-do-named.
