In detail:

- **Test: `aggregate-copies.test.js` awaits SystemVerilog's classes (#12025):** it compiled at once and had been failing since they are loaded after the modules are evaluated (#11935); it awaits the loading now, as the app's compiles do.
