In short:

- **Move to Library with its sub-modules:** Move to Library of a module that instantiates others of its device asks
  whether they go to the Library too, or only the module.

In detail:

- **Move to Library of a module with sub-modules asks (#8229):** the modules of its place it instantiates, through every
  level, named in the question: Move All to Library (each moved, its device listing it), Only This Module, or Cancel
  (`core/library-moves.js`); the MCP's `move_to_library` `submodules` (true or false), refused without, its sub-modules
  named.
