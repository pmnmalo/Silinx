In detail:

- **Silinx HLS: a struct or an `hls::vector` read from a stream as a `for`'s only statement (#10768)**, with no braces
  (`for (…) c[i] = s.read();`), is compiled, as it was with them. It was refused with "an expression expected, not '{'".
