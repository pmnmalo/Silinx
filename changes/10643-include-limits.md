In detail:

- **A Verilog file that includes itself is refused with one error (#10643):** one that included itself more than once
  compiled without end. A source includes at most 32 768 files, 16 777 216 characters in all, each limit with its error, far
  above a real design's (UVM's library includes 168 files).
