In short:

- **Silinx HLS, a `float` or `double` to a wide integer:** a conversion to `long long`, `unsigned long long` or an `ap_int` wider than
  32 bits gives the right value in the hardware; it kept only 32 bits.

In detail:

- **A `float` or `double` converted to an integer wider than 32 bits, at its own width (#9672):** the hardware went through a 32-bit
  conversion with no message (`(long long)5e9` gave 705032704). The soft-float library now makes the conversion for each
  width a design uses (`toWide`, `core/c-softfloat.js`), C's integers and `ap_int` / `ap_uint` alike.
