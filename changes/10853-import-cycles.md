In detail:

- **The modules' import cycles kept from growing (#10853):** a test holds the size of the largest group of modules that
  import each other, in the interface, the core, the server and the packages, and how many groups there are: they may go
  down, not up. Nothing changes in use.
