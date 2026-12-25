In detail:

- **A component's defaults (#10893):** a generic that a VHDL instance of a component does not map is elaborated with the component's
  default, not the entity's (src/vhdl-components.js). The parser keeps a component's generics, a package's components too (`components`),
  and marks an instance of a component (`ofComponent`); an elaborated parameter given so has its expression, `byDefault`.
  One that the component names with no default, not mapped, is an error at the instance.
