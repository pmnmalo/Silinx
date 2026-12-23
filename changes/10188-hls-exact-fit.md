In detail:

- **Silinx HLS: a path exactly as long as the clock's period allows fits it (#10188):** the sum of its delays could come out a
  rounding over (14.600000000000001 ns for 14.6), and its last operation then went to the next cycle: a cycle, a pipeline's II or
  registers more than needed. One comparison, with a tolerance of a billionth of a ns, everywhere the clock is compared.
