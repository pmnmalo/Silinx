In detail:

- **A project with no FPGA in the UI tests, as #8129 shows it (#8195):** test/ui/project-kind-step.test.js expects
  Implement's task and the flow's menu items there, and checks that every flow item is disabled. test/ui/tasks-after-none.test.js
  (#6710) brings Implement forward with its Design Summary, the constraints file being Design's since #8085.
