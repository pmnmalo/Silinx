// HAL's differential equation solver (Paulin and Knight, 1989): y'' + 3xy' + 3y = 0 by Euler's method, the classic
// scheduling benchmark (6 multiplications, 2 additions, 2 subtractions, a comparison an iteration), its loop a state
// machine. Silinx HLS (#6625).
int diffeq(int x, int y, int u, int dx, int a) {
  while (x < a) {
#pragma HLS LOOP_TRIPCOUNT max=16
#pragma HLS PIPELINE off
    int x1 = x + dx;
    int u1 = u - 3 * x * u * dx - 3 * y * dx;
    int y1 = y + u * dx;
    x = x1;
    u = u1;
    y = y1;
  }
  return y;
}
