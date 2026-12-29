In short:

- **A project of before opened with no version of it kept:** when its version before cannot be kept (no room, a folder that cannot
  be written), the console says so, and a file you changed by hand is not removed.

In detail:

- **The version kept before an opening's changes, when it cannot be (#10853):** the console said `its version before kept` all the same. A
  WARNING line now says why it was not, and the opening's lines say `its version before not kept`, in the local server, the MCP server and the browser
  edition. A bench drawing's HDL file changed outside Silinx, removed because its text was in that version, stays until an
  opening keeps one.
