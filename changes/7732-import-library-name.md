In short:
- Import Source refuses a file declaring a Library module's name, as New Source and Rename do.

In detail:
- Import Source (Add Source's Import Files) and the MCP's import_source refuse a copy outside lib/ that declares a Library module's name (an HDL file's entity or module, a drawing's name), with #7428's words; the other files copied (core/import-source.js libraryModules) (#7732).
