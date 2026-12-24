In detail:

- **An example's copy in a function of its own (#10417):** New Project's from an example, in the browser edition's store
  (`web/js/project-store.js`), moved out of `projectOps`, which two changes merged together had taken past the 300 lines a
  function may have. No change of behaviour.
