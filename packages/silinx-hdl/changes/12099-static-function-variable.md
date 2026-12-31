In detail:

- **A static function that keeps a value (#12099):** `synth-static-calls.js` makes its calls in a process a task's, before the statement that has them
  and under the conditions of its `&&`, `||` and `?:`, its result in a variable of the process; `synth-static.js` then keeps it as a task's.
  The calls that it cannot do so for (`synth-static-left.js`: a `case` item, what a loop's turns depend on) stay a function's, with a warning.
  Test: static-function-kept.
