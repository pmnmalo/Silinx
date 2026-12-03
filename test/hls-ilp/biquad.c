// A biquad (a second-order IIR section, direct form I) over a block of samples, its loop pipelined: 5 multiplications,
// 4 additions an iteration, the feedback through y1 and y2 binding the II. Silinx HLS (#6625).
void biquad(const int xs[32], int ys[32], int b0, int b1, int b2, int a1, int a2) {
  int x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (int i = 0; i < 32; i++) {
#pragma HLS PIPELINE II=1
    int x = xs[i];
    int y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    ys[i] = y;
  }
}
