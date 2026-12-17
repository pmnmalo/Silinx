In detail:

- **Parameterized classes and classes in packages (#8804):**
  - src/sv-class.js keeps a parameterized class as a template (`{ kind: 'classtpl' }`). `specialize` declares a class
    for each list of values and types, cached by their key, and elabType calls it for `C #(…)`.
  - A package's classes are checked in packageScope.
  - `C::x` finds an imported class's static member (ImportScope).
  - compile.js gives other files a package's class names as type names.
  - The Verilog parser reads `class C #(…)`, `C #(…)` and `p::C #(…)` as types, and `extends C #(…)`.
