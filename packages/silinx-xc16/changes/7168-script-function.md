In detail:

- **The tools' functions made by the caller (#7168):** the toolchain's `scriptFunction` option, `(params, body) =>
  function`, makes each tool's function of its module's text, so that a page runs it through its Trusted Types policy;
  `new Function` by default, as before.
