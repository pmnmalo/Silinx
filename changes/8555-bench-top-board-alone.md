In short:

- **The PIC24 examples' projects have their bench as their top:** the Design pane's top row is the project's, its bench
  with its [Circuit] badge, the Explorer 16/32 under it, as the other examples'; so is a new processor board project's
  before Add Bench.

In detail:

- **A processor board alone on its bench: the bench the project's top (#8555):** `core/project-assembly.js`
  `projectAssemblies` counted no assembly for a single device project's bench holding its board alone (#6477: none till Add
  Bench), so the board's row was the top; the Explorer 16/32, which has no Add Bench, never had its bench as its top. Such a
  bench is its assembly now (project_info's tree alike); Add Bench still completes it (#6539). A test that every example's
  project has its bench as its top (`test/examples-bench-top.test.js`).
