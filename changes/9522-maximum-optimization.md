In short:

- **Optimization Maximum on the iCE40, ECP5 and Gowin boards:** a fourth choice in Process Properties, which places and
  routes a design up to 40 times, for five minutes at most, and keeps the fastest, about 2 % faster than Speed on average on
  the examples.

In detail:

- **Optimization Maximum (#9522):** beside Fast, Area and Speed, on the iCE40, the ECP5 and the Gowin: Speed's synthesis,
  and Place & Route with up to 40 of nextpnr's seeds within five minutes, never fewer than Speed's. Saved as `impl.maximum`
  with Speed's properties, so an earlier Silinx, ISE and another device read it as Speed; the MCP tool
  `set_process_properties` takes `optimization: maximum`.
