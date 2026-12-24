In short:

- **Renaming a device:** the project's stimulus files follow its new name, so that Simulate runs as before.

In detail:

- **A renamed device's stimulus files still named it by its old name (#10016):** a `.stim.json` names the devices and the
  terminals of its steps, and nothing renamed them: the next run was refused (`no terminal 'uno.usb' on the bench`). They
  follow now (`core/bench-stimulus-rename.js`), a board's own terminal too (`uno.usb`, `microbit.repl`), in the interface,
  the MCP's `edit_circuit` and `change_device`, a board change that renames the device and a reserved name corrected as the
  project opens. The rest of the file is left as it was written; a rename that fails takes them back.
