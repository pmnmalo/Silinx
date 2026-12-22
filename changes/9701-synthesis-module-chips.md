In detail:

- **A project's own chips in the server's flows (#9701):** a circuit holding a chip of a module of the project, or one of
  its KiCad parts, no longer makes synthesis warn that the part is not in the library: the flows load the project's parts
  before they make the circuits' HDL, as Check Circuit does.
