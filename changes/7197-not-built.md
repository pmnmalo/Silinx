In short:
- A module of the device's sources that its top module does not instantiate is not built, and the console says so.

In detail:
- The modules of a device's design sources outside its top's hierarchy are named in a line of information of Synthesize (the Silinx toolchain, ISE, the browser edition): "<module> (<file>): not built: the top module '<top>' does not instantiate it"; none when every one is used, never a warning (core/top-hierarchy.js notBuilt, notBuiltLine; server/ise.js generateBuild's notes). Portuguese. Part of #7197.
