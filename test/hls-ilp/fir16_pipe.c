// A 16-tap FIR filter over two memories, its loop pipelined: a memory's port and the accumulation bind the II.
// Silinx HLS (#6625).
int fir16_pipe(const int x[16], const int c[16]) {
  int acc = 0;
  for (int i = 0; i < 16; i++) {
#pragma HLS PIPELINE II=1
    acc += x[i] * c[i];
  }
  return acc;
}
