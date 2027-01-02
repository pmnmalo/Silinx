In detail:

- **A static function that keeps a value (#12099):** `synth-static-calls.js` makes its calls in a process a task's, before the statement that has them
  and under the conditions of its `&&`, `||` and `?:`, its result in a variable of the process; `synth-static.js` then keeps it as a task's.
  Test: static-function-kept.
