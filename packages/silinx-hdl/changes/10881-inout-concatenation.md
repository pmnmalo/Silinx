In detail:

- **An `inout` on a concatenation (#10881), and a VHDL port map by elements:** two copies, one each way, for each of its parts, as a part of one signal has (#4360); the
  only copy was the one out of the port, so the module did not see the other drivers of the nets.
