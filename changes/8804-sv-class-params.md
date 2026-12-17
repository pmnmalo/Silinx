In short:

- SystemVerilog parameterized classes (`class C #(int N = 4, type T = int)`), and classes declared in packages.

In detail:

- **Parameterized SystemVerilog classes and classes in packages (#8804, phase 2 of #8664, its fourth part):** value and
  type parameters with their defaults. Each specialization (`C #(8, string)`) is a class of its own, with its own
  static properties. A class may extend a specialization. A package's classes are used as `p::C`, `p::C #(…)`, or
  imported, with `C::x` of an imported class; their methods are checked with the package, and a parameterized class's
  methods in the class its defaults make. Another file sees a package's class names as types.
