In detail:

- **A carry chain's COUT out through DMUX (#7206):** a slice's route-through `_ROUTETHROUGH COUT:DMUX`, the chain's carry
  out taken to the fabric by the D output mux, as ISE routes it, sets the D output mux's carry bits (`DOUTMUX=CY`), as
  the slice's own `DOUTMUX::CY` does; `fpga/s6/bitgen-slice.js` `routeThroughs` had left it out. Found on ISE's pong on
  the XC6SLX9 (#7066): its 621 slice tiles now all as ISE writes them. The open flow's router may take that route-through
  too (`route-nets.js`), but none of the examples' routings on the Nexys3 and the Atlys does (they set `DOUTMUX::CY`).
  Tests: s6-check-slice.
