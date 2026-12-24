In detail:

- **An entity's architectures (#10264):** a module keeps all of its (`archs`, src/architectures.js); an instance is elaborated with the one
  it names (`architectureOf`), and one that the entity has not is an error. A configuration specification is applied to its region's
  component instances (src/vhdl/parse-config.js); a configuration declaration is read (the parse's `configurations`) and refused when it
  chooses another architecture or entity than the one taken.
