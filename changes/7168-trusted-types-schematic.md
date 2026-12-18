In detail:

- **Trusted Types, the schematic and its symbols (#7168, phase 2a):** every HTML sink of the Schematic editor, the
  schematic viewer, the symbols' editor, palette and datasheet goes through the pages' Trusted Types policy
  (`trustedHtml(…)`), an element emptied by `replaceChildren()` rather than `innerHTML = ''` (a string Trusted Types
  refuses); the same DOM. `test/safe-output.test.js` gates what reaches the policy in the converted files: a constant,
  a constant icon, an escaping helper's call, a template of these, or an argument of its reviewed list, each with its
  reason (SECURITY.md).
