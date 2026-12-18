In detail:

- **Trusted Types, ISim, the wizards and the dialogs (#7168, phase 2c):** the simulator's window, its toolbar, tree,
  objects and menus, the New Source, module, chart and test bench wizards, the device picker and the toolchain dialog:
  their HTML sinks through the pages' Trusted Types policy (`trustedHtml(…)`), an element emptied by
  `replaceChildren()`; the same DOM. `test/safe-output.test.js`'s gate takes a choice between safe values, a
  concatenation or an `||` of them as safe (the condition never reaches the HTML), and keys a long reviewed argument by
  its beginning and a hash of the whole of it, so that a change anywhere in it is reviewed again.
