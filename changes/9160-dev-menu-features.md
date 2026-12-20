In short:

- **Handwritten tables and schematics, and the Pen and Touch Test, in every build:** *Handwritten Boolean Algebra…* is
  in the Boolean Algebra editor's menu ⋮, *Handwritten Schematic…* in the Schematic editor's menu, *Pen and Touch
  Test…* in Help; the Development menu holds only the development build's changes and commit.

In detail:

- **The Development menu's features in every build (#9160):** the whole truth table drawn by hand
  (`handwrittenTable`) is an item of the truth table editor's ⋮ menu, the hand-drawn schematic one of the schematic
  editor's menu, after Rearrange Schematic (hidden in a read-only schematic), and the Pen and Touch Test one of Help,
  after Keyboard Shortcuts (its module loaded on first use); `web/js/devmenu.js` keeps All Changes and This Build on
  GitHub, what tells a development build from a release; the MCP parity lists the three items, the Portuguese
  translations their titles; the UI tests open them from their new places, with no development build.
