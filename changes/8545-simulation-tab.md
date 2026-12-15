In short:

- There is one side panel, with the tabs Start, Design, Simulation, Implementation, Files and Collaboration. The task
  bar's Simulate brings it forward on its new Simulation tab: the test benches, and a simulation's Instances and Objects.
- The waveforms open in the document area beside the sources, their tabs among theirs; a simulation brought to the front
  brings the Simulation tab forward.

In detail:

- **Simulate made a tab of the side panel (#8545):** Design is the only task (`barTasks`, `core/tool-descriptors.js`; the
  Simulate entry is kept, `page: true`, to tell which tools simulate).
  - The side panel has a tab "Simulation" ("Simulação") between Design and Implementation (`web/js/tasks-sim-tab.js`). With
    no simulation open it holds Simulate's tree (the test benches, the module and model prompts, a bench of several
    devices' tree); with one open, SSim's Instances and Objects, moved out of the simulation's document: the one in front's,
    else the last one shown while it is open.
  - Simulate's own side panel, its tabs and its Files page are gone (`tasks-sim-files.js`, `tasks-sim-split.js`): the
    Files page is the side panel's Files tab.
  - The tab chosen, or Simulate, brings the simulation it shows to the front (as the Implementation tab its Design
    Summary); a simulation brought to the front brings the tab forward.
  - The simulations are documents as any other: a source and a simulation are no longer kept apart by task, and closing
    one brings the last one before it forward.
  - The tab's dot and tooltip give the simulation checks' state; it is hidden with no project, or when the tool does not
    simulate. The console shows Simulation's lines while it is in front.
  - A layout saved with Simulate in front opens Design on this tab. On a phone, Simulate (as Implement and Collaborate)
    shows the side panel's pane.
