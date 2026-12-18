In detail:

- **Trusted Types, the scripts' addresses (#7168, phase 3):** every Worker the pages and their Workers start (the
  Silinx toolchain's, Yosys's, the HDL check's, the compilers', the bench's and its engines', ELK's), ELK's `<script>`
  and the browser edition's service worker are started through the pages' Trusted Types policy
  (`core/trusted-types.js`, `trustedScriptUrl(…)`, the HTML's policy too), which takes an address only from the page's
  own origin, a `blob:` Silinx made of a Worker's embedded text (`scriptBlobUrl(…)`, the single-file edition's), or the
  browser edition's assets' site, and refuses any other (another origin, a `data:` or `javascript:` address, a `blob:`
  made elsewhere), in a browser with no Trusted Types too; `test/trusted-types.test.js` checks it and that every such
  sink of `web/` and `core/` goes through it.
