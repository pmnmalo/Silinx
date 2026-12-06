In short:

- The G2553's Comparator_A+.

In detail:

- **The G2553's Comparator_A+ (#7361):** src/comparator.js, as SLAU144 chapter 21 and SLAS735J have it: CACTL1, CACTL2
  and CAPD; the + terminal CA0..CA2 (P2CA4, P2CA0) and the - one CA1..CA7 (P2CA3..P2CA1) on P1.0..P1.7, or an internal
  reference on one of them (CAREFx, CARSEL) at the data sheet's typical values (0.24 VCC, 0.48 VCC, the diode's 490 mV);
  CAEX's exchange and inversion, CASHORT, CAF's filter (1.5 µs); CAIFG on CAOUT's edge (CAIES), its interrupt on the
  Comparator_A+ vector, cleared as it is taken; CAOUT on P1.3 and P1.7 (src/ports.js) and Timer0_A3's CCI1B
  (src/timer-a.js `input`). A pin's voltage from outside is the ADC's (src/adc.js `voltage`, `onInput`;
  `cpu.comparator.setInput`), else its digital level's. Test: msp430-comparator.
