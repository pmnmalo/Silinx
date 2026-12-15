In detail:

- **The debugger's Try it test expects Run to Cursor's stack from where its step stopped (#8567):** the call stack holds
  the calls since Pause; when Pause stopped the program inside `wait` and Step Into stayed there, Run to Cursor reaches
  line 19 in the same call, its stack the step's (`wait` alone), which the test took for a failure.
