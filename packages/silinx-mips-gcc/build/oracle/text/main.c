/* The C library: printf on UART2 (the Explorer 16/32's serial port), numbers read and written, strings, sorting, the heap,
   setjmp. What it writes is the test's to compare. */
#include <errno.h>
#include <limits.h>
#include <setjmp.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <xc.h>

static jmp_buf back;
static int compare(const void *a, const void *b) { return *(const int *)a - *(const int *)b; }
static void leave(int n) { char deep[40]; sprintf(deep, "%d", n); longjmp(back, atoi(deep)); }

int main(void) {
  U2BRG = 12;
  U2MODEbits.ON = 1;
  U2STAbits.UTXEN = 1;
  printf("hello %d %u %lx %s %c%%\n", -42, 42u, 0xBEEFul, "PIC32", '!');
  printf("%.3f %g %e %5.1f|%-6d|%06d\n", 3.14159, 0.1, 12345.678, -2.25, 17, 17);
  printf("%lld %llx\n", 1234567890123456789LL, 0x123456789ABCDEFULL);
  int n[] = { 5, -3, 9, 0, 7 };
  qsort(n, 5, sizeof n[0], compare);
  printf("%d %d %d %d %d\n", n[0], n[1], n[2], n[3], n[4]);
  char *s = malloc(32), *t = malloc(100);
  strcpy(s, "one");
  strcat(s, " two");
  printf("%s %u %d %s\n", s, (unsigned)strlen(s), strcmp("abc", "abd") < 0, strchr(s, 't'));
  memset(t, 'x', 10);
  t[10] = 0;
  memmove(t + 2, "abc", 3);
  printf("%s %d\n", t, memcmp(t, "xxabc", 5));
  free(s);
  free(t);
  errno = 0;
  void *volatile much = malloc(100000);
  printf("%d %d\n", much == NULL, errno == ENOMEM);
  printf("%.10g %ld %d\n", strtod("2.718281828", NULL), strtol("-0x7f", NULL, 16), INT_MAX);
  int from = setjmp(back);
  if (!from) leave(3);
  printf("back %d\n", from);
  exit(0);
}
