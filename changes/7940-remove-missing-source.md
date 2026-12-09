In short:

- **A missing source can be removed:** a row of the Design pane whose module's source is gone (a chip of the bench
  `U2 : aaa (missing)`, a device's listing of a Library module whose files are gone) is removed by its Remove or the
  Delete key: its reference goes, no file is deleted. Renaming a module renames its chips on the bench, and removing a
  bench module removes its chips, so they no longer go missing.

In detail:

- **A missing source's row removed (#7940):** its menu Remove and Add Source…, where Remove passed the file `?` on (Remove
  from Project removed nothing, Remove and Delete File failed with "cannot delete ?"); its Remove, asked nothing, takes
  the reference away at its row's place (the chip deleted from the bench, the device's listing dropped, its top unset),
  the console saying `aaa removed from the project: its source is missing, no file to delete.` after the uses removed
  (core/module-remove.js removeMissing); a device's listing of a module that is gone shown as a missing row; an instance of
  a missing module in another module's HDL keeps no Remove. The MCP's `remove_from_project` `module` (with `place`, at that
  place only) does the same.
- **A module renamed renames its chips on the bench (#7941):** Rename… and the MCP's `rename_module` rename its virtual
  chips and its devices' tops and Modules listings in the circuits (core/rename.js renameModuleInCircuit), where they kept
  the old name and showed missing.
- **A bench module removed takes its chips with it (#7942):** as a Library module's uses (#7625), its chips on the bench
  named in the question's warning and deleted with it, in the Design pane and the MCP's `remove_from_project`, where they
  stayed as chips of a missing module.
