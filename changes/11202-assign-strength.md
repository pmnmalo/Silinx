In detail:

- **A Verilog `assign m = n;` of a net that is only pulled drives `m` strongly in the simulation (#11202)**, as the language says: with another driver that disagrees `m` is `x`.
  The pull was passed on as weak, and the conflict did not show. An `always` block's and a gate's too.
