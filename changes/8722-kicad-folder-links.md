In detail:

- **The MCP's import_part reads a .kicad_symdir folder's plain files only (#8722):** a symbolic link in the folder to a
  file elsewhere is no longer read (nor quoted in an error), as the other folders the MCP reads skip links.
