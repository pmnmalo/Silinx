In short:

- **Silinx HLS, a wrong result corrected:** a pipelined loop that reads the same element of an array before and after a `break`
  or a `continue` could return another value than the C. It is right now; a module made before should be made again.

In detail:

- **A pipelined loop's value taken a cycle before it is there (#10187):** two reads of an element in an iteration are made one;
  when a second `break` or `continue` between them depended on a value read from a memory, that one read waited for a
  value that comes after it, and the loop's hardware returned another value than the C, with no warning. The first read's condition is
  now enough. Every pipeline's schedule is also checked before its HDL is written: one that uses a value too early is an error,
  never hardware.
