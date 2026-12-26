In short:

- **Silinx HLS: a stream's read in `?:`, after `&&` or `||` takes a value only when C would.** The design hung or gave wrong values.

In detail:

- **A stream's read that may not run (#11078)**: `c ? s.read() : 0` read the stream whatever `c`. The read is now made in an `if` of
  its condition, before its statement. In a loop's header, or beside another side effect of its statement, it is refused with a message.
