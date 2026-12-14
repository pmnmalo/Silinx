In short:

- The task bar is Design | Simulate | Implement | Collaborate. Implement and Collaborate open Design's side panel on its
  new Implementation tab (between Design and Files) and on its Collaboration tab. The Design Summary, the reports and
  iMPACT open in Design.
- With no project open, the four buttons are off and the document area shows Start: open or create a project.

In detail:

- **Implement made Design's Implementation tab (#8388):** the tasks are Design and Simulate (`barTasks`,
  `core/tool-descriptors.js`; the Implement entry is kept, `page: true`, to tell which tools implement).
  - Design's side panel has a tab "Implementation" ("Implementação") after Design (`web/js/tasks-impl.js`). It holds the
    top's processes or the bench's Implement tree, with the flow's files above them.
  - The tab's dot and tooltip give the last run's status. It is hidden with no project, or when the tool does not
    implement.
  - Brought forward (its tab or the Implement button), it opens the Design Summary. An implementation that ends while
    it is in front brings the Summary forward (#802). Opening a project no longer opens the Summary: it opens in Design
    with no extra tab. The console shows Implementation's lines while it is in front.
  - The Implement task's Files tab is gone: its list is now the tab's.
  - A layout saved with Implement (or Program) in front, or a design link with `t: impl`, opens Design on this tab.
- **The task bar's buttons: Design, Simulate, Implement, Collaborate (#8388):** Implement and Collaborate bring Design forward on
  its Implementation and Collaboration tabs, Design on its Design tab, each showing the side panel if it was folded.
  Collaborate is off, not hidden, with no git and no live sharing. The button pressed follows the task and Design's tab in front.
- **No project: every task button off, a Start page (#8388):** the empty document area shows Start, the Start page's icon
  and "Open or create a project." ("Abra ou crie um projeto."). Design's button stayed on before (#1260).
