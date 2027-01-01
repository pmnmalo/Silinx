In short:

- **Undo after [Add]:** a source made or imported from a row's [Add] in the Design pane can be undone in one step, as from
  the Project menu.

In detail:

- **A row's [Add] leaves its Undo step (#12210)**, "Undo Add Source", for every source type, its wizard and Import Files, on a
  device's, a Zynq's PS's, the bench's and the Library's rows; the Simulation tab's [Add] (New Test Bench) too. Before, the
  command ran outside the project's history: no step, and an open document it wrote did not show it.
- **A version of the project is kept before Add Source from a row too (#12210)**, as from the menu: an import that replaces a
  file had none to go back to.
