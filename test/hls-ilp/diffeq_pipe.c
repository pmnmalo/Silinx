// HAL's differential equation solver (Paulin and Knight, 1989), its loop pipelined: the recurrences on x, u and y bind
// the II. Silinx HLS (#6625).
int diffeq_pipe(int x, int y, int u, int dx, int a) {
  for (int i = 0; i < 16; i++) {
#pragma HLS PIPELINE II=1
    if (x < a) {
      int x1 = x + dx;
      int u1 = u - 3 * x * u * dx - 3 * y * dx;
      int y1 = y + u * dx;
      x = x1;
      u = u1;
      y = y1;
    }
  }
  return y;
}
