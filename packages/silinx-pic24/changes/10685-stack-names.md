In detail:

- **The assembler gives the linker's `__SP_init` and `__SPLIM_init` (#10685):** the stack's start, the first address after
  the data sections, and its limit, 16 bytes below the stack's end, as XC16's linker gives them; they were unknown symbols.
  The end, the guard and the least a stack takes are the device's (`LINK` in `gb610-names.js`). A linked program whose data
  leaves the stack less than 32 bytes is refused, as XC16's linker refuses it.
