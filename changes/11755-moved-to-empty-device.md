In detail:

- **A file moved to a device that has no files yet goes there (#11755):** Rename in the Files page, and the MCP's
  `rename_file`, put it in the folder it was leaving (`fb/fa/src/top.v` for `fa/src/top.v`), since a device was known by its
  files alone; the bench's devices are known now.
