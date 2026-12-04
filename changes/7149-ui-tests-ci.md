In detail:

- **The UI tests of CI pass again (#7114, #7115, #7116, #7149):** six parts of about 29 minutes each (five of 31 to 40
  minutes, one cut off by the step's 40 on 2026-12-04; .github/workflows/ci.yml, test/ci-workflow.test.js); New
  Project's Board Type and the Parts panel's Boards with the STM32's (#5756, #5215, since #6647's boards); a project
  made from an example opens its bench after the project, its toast after it, so the gates example's test (its
  schematic) and the browser edition's reload test (its knight.vhd, in front after the reload: WebKit's failure since
  2026-12-02, #4694) wait for that toast before opening a file; the Explorer 16/32's cable to the terminal drawn once
  the terminal's node is in the System (a slow runner pressed it before: "T1 is no board of the bench", #5484).
