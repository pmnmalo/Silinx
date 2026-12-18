In short:

- A task or method call whose argument is the string `")"` or `"("` is read as a call again.

In detail:

- **A task call with a string `")"` or `"("` (#8893):** the parser found a call's closing parenthesis by the tokens'
  text, so a string literal `")"` counted as one and `q.push_back(")");` was read as an assignment ("expected '=' but
  found '('"); only the operators count now, in a covergroup's arguments too. Tests: lang-verilog-stmts.
