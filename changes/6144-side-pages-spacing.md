In short:

- **The Start page as the Collaboration and Teaching pages:** in the Silinx interface the Start page's sections now sit
  where the Collaboration and Teaching pages' do, with the same margins, gaps, headings and rows.

In detail:

- **The side panel's pages of boxes alike (#6144):** the Start page's own padding in the Silinx interface (its boxes
  12px from the edge, its first heading against the tabs: a leftover of #1409's bar of buttons, gone since #5939)
  removed, so the three pages use the pages' padding (`.page`) and one rule for their first heading; a UI test
  (`test/ui/side-pages-spacing.test.js`) compares their computed padding, insets, gaps, headings and rows, in both
  interfaces, light and dark, in Portuguese and on a narrow screen.
