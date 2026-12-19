In detail:

- **A typedef of a class outside a package (#9107):** `typedef r #(int) ri;` (or `typedef c t;`, or a typedef of such a
  typedef) in the compilation unit or in a module said "unknown type 'r'": a module bound its typedefs before its
  classes. It is now bound in its place among the classes, after the class it names, as in a package. Tests:
  lang-verilog-sv-class.
