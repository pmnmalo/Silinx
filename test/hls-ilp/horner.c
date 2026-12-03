// A polynomial of degree 7 by Horner's rule: a chain of multiplications and additions, no parallelism to gain.
// Silinx HLS (#6625).
int horner(int x, int a0, int a1, int a2, int a3, int a4, int a5, int a6, int a7) {
  return ((((((a7 * x + a6) * x + a5) * x + a4) * x + a3) * x + a2) * x + a1) * x + a0;
}
