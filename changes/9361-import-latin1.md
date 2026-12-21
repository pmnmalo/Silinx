In short:

- **Add Source and Import Project…** keep the accents of a source saved in Latin-1.

In detail:

- **Latin-1 sources imported (#9361):** the import gate replaced each accent of a text file that is not UTF-8, with a warning,
  and Add Source, the MCP's `import_source` and an import into the browser's own storage kept that text. It now reads the file
  with its accents, and the warning says that it was read as Latin-1.
