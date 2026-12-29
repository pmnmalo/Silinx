In short:

- **A Remove with local copies cut short is put right:** when the browser or Silinx stops in the middle of removing a Library module with Make Local Copies,
  the project's next opening finishes it, or takes it back, and the console says so.

In detail:

- **Remove of used Library modules with local copies as one noted change (#11672):** the copies, the uses renamed, the bench, the sources out of the project and
  their files deleted are written as one change, noted first and asked for in one request; the MCP server's `remove_from_project` and `delete_file` with
  `in_use` `copy` too. A file that another program changed in between is never written over nor deleted. One of its steps that fails, a file that cannot be
  deleted too, now leaves the project as it was. In a project shared live it is made step by step, as before, and not noted.
