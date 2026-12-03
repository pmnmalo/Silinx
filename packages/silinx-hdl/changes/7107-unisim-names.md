In detail:

- **The UNISIM primitives' names apart (#7107):** src/unisim-names.js (UNISIM_NAMES, isUnisimPrimitive), so that what needs
  only the names does not load the models; unisim.js reads them from there and re-exports isUnisimPrimitive.
