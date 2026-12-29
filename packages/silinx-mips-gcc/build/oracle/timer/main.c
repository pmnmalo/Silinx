#include <xc.h>
#include <sys/attribs.h>
#pragma config FNOSC = FRC, FPBDIV = DIV_1  // two on a line
#pragma config FWDTEN = OFF
#ifdef NEVER
#pragma config FNOSC = SOSC
#endif
#ifndef P1
#define P1 7
#endif
volatile unsigned res[8] = { 1000, 0, 0, 0, 0x5150 };
static const unsigned char table[5] = { 3, 1, 4, 1, 5 };
static unsigned zeros[4];
const char *volatile text = "PIC32";
__attribute__((constructor)) static void first(void) { res[5] = 77; }
void __ISR(_TIMER_1_VECTOR, IPL7SRS) t1(void) { IFS0CLR = _IFS0_T1IF_MASK; res[0]++; }
__attribute__((noinline)) unsigned step(unsigned s, int i) { volatile unsigned k[6]; k[i % 6] = s * 5; return k[i % 6] + i; }
void __ISR(_TIMER_2_VECTOR, IPL3SOFT) t2(void) { IFS0bits.T2IF = 0; unsigned s = res[1]; for (int i = 0; i < 40; i++) s = step(s, i); res[1] = s; res[2]++; }
void _general_exception_handler(unsigned cause, unsigned status) { res[6] = cause >> 2 & 31; res[7] = status >> 1 & 1; _CP0_SET_EPC(_CP0_GET_EPC() + 4); }
int main(void) {
  PR1 = 299; PR2 = 7999; IPC1bits.T1IP = P1; IPC2bits.T2IP = 3; IEC0SET = _IEC0_T1IE_MASK | _IEC0_T2IE_MASK;
  INTCONbits.MVEC = 1; T1CONbits.ON = 1; T2CONSET = _T2CON_ON_MASK; __builtin_enable_interrupts();
  unsigned s = 0; for (unsigned i = 0; i < 20000; i++) s = s * 33 ^ i;
  __asm__ volatile ("syscall");
  __builtin_disable_interrupts(); T1CONbits.ON = 0;
  res[3] = s + table[4] + zeros[2] + text[4]; return 0;
}
