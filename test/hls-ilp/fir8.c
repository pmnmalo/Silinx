// An 8-tap FIR filter's output, its taps unrolled: 8 multiplications and an adder tree, the classic list-scheduling
// benchmark's shape. Silinx HLS (#6625).
int fir8(int x0, int x1, int x2, int x3, int x4, int x5, int x6, int x7,
         int c0, int c1, int c2, int c3, int c4, int c5, int c6, int c7) {
  return x0 * c0 + x1 * c1 + x2 * c2 + x3 * c3 + x4 * c4 + x5 * c5 + x6 * c6 + x7 * c7;
}
