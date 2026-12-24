/* A lamp's brightness: Timer2 and CCP1 a PWM of 1 kHz on RC2, its duty the potentiometer's, smoothed */
#include <xc.h>
#include <stdint.h>
#pragma config FOSC = XT, WDTE = OFF, LVP = OFF
#define _XTAL_FREQ 4000000
#define SAMPLES 8
static uint16_t history[SAMPLES];

static void set_duty(uint16_t duty) { CCPR1L = duty >> 2; CCP1CONbits.CCP1X = (duty >> 1) & 1; CCP1CONbits.CCP1Y = duty & 1; }
static uint16_t sample(void)
{
  __delay_us(20);
  GO_nDONE = 1;
  while (GO_nDONE) ;
  return (ADRESH << 8) | ADRESL;
}
static uint16_t average(uint16_t newest)
{
  static uint8_t at;
  uint16_t sum = 0;
  uint8_t i;
  history[at] = newest;
  at = (at + 1) % SAMPLES;
  for (i = 0; i != SAMPLES; ++i) sum += history[i];
  return sum / SAMPLES;
}
void main(void)
{
  TRISCbits.TRISC2 = 0;
  PR2 = 249;
  T2CON = 0b00000101;
  CCP1CON = 0b00001100;
  ADCON1 = 0b10001110;
  ADCON0 = 0b01000001;
  while (1) {
    uint16_t v = average(sample());
    set_duty((uint16_t)(((uint32_t)v * 1000) >> 10));
    __delay_ms(1);
  }
}
