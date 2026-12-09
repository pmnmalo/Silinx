In detail:

- **project_info and list_projects read the bench (#7925):** whether a project's devices are each in its folder, with no
  board or device of the project's own, follows what its bench holds, never its profile: two devices on a bench whose
  project was started as a circuit are reported as its two devices, no longer as a project with no board.
