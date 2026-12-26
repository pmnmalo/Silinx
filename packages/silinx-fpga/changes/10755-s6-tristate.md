In short:

- **Tri-state and bidirectional pins on the Spartan-6 boards** (Nexys3, Atlys, Mimas V2, EDGE Spartan 6), an I²C bus's SDA among them, build with
  the Silinx toolchain. *Implement Design* ended with "Failed to route arc" and no bitstream.

In detail:

- **The Spartan-6's way to a pad's T has its bits (#10755).** A tri-state output or a bidirectional pin did not route on the Spartan-6:
  the four switches to a pad's T were unknown to the bit database, on every pad, and so left out of nextpnr's chip database. They are ISE's now,
  read in its bitstreams of tri-state outputs on every pad of the XC6SLX9, XC6SLX16 and XC6SLX45, and the routing check takes a pad's data and its
  enable as two nets through one OLOGIC2. nextpnr-himbaechel-spartan6 0.8.0 (pmnmalo/nextpnr-spartan#81) has chip databases made with them, and
  with the delays of Silinx's timing model as it is now: a design without such pins may be placed and routed otherwise. The 12 examples keep
  their size on the four boards, their periods 0.6 % shorter on average, from 8.4 % shorter to 5.5 % longer. THIRD-PARTY-NOTICES follows.
  Tests: s6-tristate, s6-tristate-flow (on the four boards, in Verilog and in VHDL, the routed design simulated as its netlist).
