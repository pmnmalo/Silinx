In short:

- **Try it: only its panel green:** the Properties of the schematic and of the circuit keep their own look while Try it
  runs.

In detail:

- **The side panels never green during Try it (#8213):** the schematic's and the circuit's Properties no longer take Try
  it's body's class (`try-it-body`, #3924); only Try it's panel is green (docs/UI-GUIDELINES.md). A regression test in
  test/ui/try-panel.test.js checks every editor's side panels while it runs.
