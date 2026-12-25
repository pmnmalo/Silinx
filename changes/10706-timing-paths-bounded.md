In short:

- **A large design's build no longer ends without its bitstream after routing** ("Invalid string length"), and its Static
  Timing Report opens faster.

In detail:

- **Static Timing Report, Paths panel: at most 5000 pairs of registers kept (#10706).** The Spartan-3E's and the Spartan-6's
  timing analysis wrote the worst path between every two registers, hundreds of megabytes for a large design, and the build
  failed when they were longer than a string can be. Of a design with more than 5000 pairs, each register's slowest paths
  are kept. Every register is still listed, and the panel and the MCP server's `timing_paths` say when paths were left out.
