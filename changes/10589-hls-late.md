In short:

- The page starts with about 45 files fewer to load: Silinx HLS's compiler comes with the first C source.

In detail:

- **The C to HDL compiler of Silinx HLS loads on first use (part of #10589).** `core/c-hdl.js` and what only it needs, 46 modules, were part
  of the page's start-up through `core/view-hdl.js`: 636 modules, the limit itself. They are now loaded by the first thing that makes a
  C source's HDL (a project with a C source opened, Check Syntax, a build, a link, an export to ISE), as the circuits' generator is
  (`core/c-hdl-lazy.js`): the start-up is 591 modules. A load that fails says why on the C source and is tried again.
