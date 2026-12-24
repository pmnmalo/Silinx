In short:

- A file you save just as a project opens is no longer said "Changed outside Silinx".

In detail:

- **Silinx's own save said "Changed outside Silinx" (#10226):** a save already on its way when the page began to listen to
  the project's changes was told back to that page as another program's; so was one not answered yet when the page looked
  for what had changed while it did not listen. It is the page's own now, and another tab's in the project's other tabs;
  what another program changes meanwhile is told as before. `test/ui/git-clone-exists.test.js` failed now and then by it.
