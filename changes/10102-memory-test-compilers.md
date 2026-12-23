In detail:

- **The memory UI test measures what the page keeps, not V8's compiled code (#10102):** its Chrome runs without the
  optimising compilers, whose machine code was most of what an ISim run left in the heap (16 of 20 KB) and took the
  test past its 40 KB once; the limits are as they were.
