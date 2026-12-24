/* A calculator on the serial port, 9600 baud: 12+34= answers 46; its receiver an interrupt with a ring buffer */
#include <xc.h>
#include <stdbool.h>
#pragma config FOSC = XT, WDTE = OFF, LVP = OFF
#define SIZE 16
#define MASK (SIZE - 1)
volatile char ring[SIZE];
volatile unsigned char head, tail;

void __interrupt() receive(void)
{
  if (RCIE && RCIF) {
    if (OERR) { CREN = 0; CREN = 1; }
    ring[head & MASK] = RCREG;
    head++;
  }
}
bool available(void) { return head != tail; }
char get(void) { char c; while (!available()) ; c = ring[tail & MASK]; tail++; return c; }
void put(char c) { while (!TXIF) ; TXREG = c; }
void print(const char *s) { while (*s) put(*s++); }
void number(long v)
{
  char buffer[11]; signed char i = 0;
  if (v < 0) { put('-'); v = -v; }
  do { buffer[i++] = (char)('0' + v % 10); v /= 10; } while (v);
  while (--i >= 0) put(buffer[i]);
}
long calculate(long a, char op, long b, bool *ok)
{
  *ok = true;
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': if (b != 0) return a / b; /* fall through */
    default: *ok = false; return 0;
  }
}
void main(void)
{
  long a = 0, b = 0; char op = 0, c; bool ok;
  SPBRG = 25; BRGH = 1; SYNC = 0; SPEN = 1; TXEN = 1; CREN = 1;
  RCIE = 1; PEIE = 1; GIE = 1;
  print("Ready\r\n");
  for (;;) {
    c = get();
    put(c);
    if (c >= '0' && c <= '9') { if (op) b = b * 10 + (c - '0'); else a = a * 10 + (c - '0'); }
    else if (c == '=') {
      long r = calculate(a, op, b, &ok);
      if (ok) number(r); else print("Error");
      print("\r\n");
      a = b = 0; op = 0;
    } else op = c;
  }
}
