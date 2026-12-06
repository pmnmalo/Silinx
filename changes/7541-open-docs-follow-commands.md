In short:

- A command that rewrites an open file (Move to Library listing a device's Modules in the open bench) now shows it in
  its editor: the bench's next save is no longer refused as "changed meanwhile", and nothing it wrote is lost.

In detail:

- **The open documents follow a command's writes (#7541):** the project's history (web/js/history.js) tells, once a
  command ends, the files it changed (`written`), and their open documents with no changes of their own show what it
  wrote (web/js/docs-written.js): a text editor's text set, a drawing (the bench in the Circuit editor) opened again from
  its file. Before, Move to Library rewrote bench.circ.json behind its open editor: its next save was refused as changed
  meanwhile, and saved again it wrote its stale copy over the device's Modules. Every recorded command is covered (a
  rename, a removal, a device's top too); a document's own save is no change (its last text), and one with unsaved
  changes is left as it is. Changes made outside the page (the MCP server's) were already followed (#2843, #6707).
  Tests: history (the files told), the UI test library-moves (the bench open while a module moves to the Library, then
  edited and saved: no refusal, its Modules kept), which fails before.
