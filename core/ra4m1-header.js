// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The RA4M1 programs' header (#10124: the Arduino Uno R4's Renesas R7FA4M1AB): Silinx's own, written from the RA4M1 Group
// User's Manual: Hardware (R01UH0887: each register's address and bits), its blocks named as Renesas's CMSIS header names
// them (R_PORT1->PODR, R_PFS->PORT[1].PIN[11].PmnPFS, R_SCI2->TDR), so that a register-level code reads the same. A C text,
// the build's silinx/ra4m1.h. Isomorphic ES module, no DOM.
import { bits, enumIrqs } from './stm32-header-lib.js';
import { EVENTS, LINKS } from '../packages/silinx-cortexm/src/ra4m1-maps.js';

/** The interrupts: the ICU's 32 links, each given an event by its IELSR (IEL0_IRQn, IEL0_IRQHandler…). */
export const IRQ_RA4M1 = Array.from({ length: LINKS }, (_, n) => `IEL${n}`);

const TYPE = { 1: 'uint8_t', 2: 'uint16_t', 4: 'uint32_t' };

/** A block's struct, from its registers by offset ([offset, bytes, name, array's length]), the gaps reserved. */
function block(name, regs) {
  const out = [];
  let at = 0;
  for (const [off, size, reg, n] of regs) {
    if (off > at) out.push(`  uint8_t RESERVED${at}[${off - at}];`);
    out.push(`  __IO ${TYPE[size]} ${reg}${n ? `[${n}]` : ''};   /* 0x${off.toString(16).toUpperCase().padStart(2, '0')} */`);
    at = off + size * (n || 1);
  }
  return `typedef struct {\n${out.join('\n')}\n} ${name}_Type;\n`;
}

// each bit named by its register: `of('R_SCI0_SCR', { TE: 5 })`
const of = (reg, map) => Object.entries(map).flatMap(([n, bit]) => [`${reg}_${n}_Msk`, bit]);

export const RA4M1_H = String.raw`/* Silinx's header of the RA4M1 (#10124): the R7FA4M1AB's registers as its hardware manual (R01UH0887) maps them, its
 * blocks with the names of Renesas's CMSIS header. Copyright 2026 Pedro Maló, AGPL-3.0-only (Silinx's own). */
#ifndef SILINX_RA4M1_H
#define SILINX_RA4M1_H
#define RA4M1
#define __NVIC_PRIO_BITS 4U

typedef enum {
${enumIrqs(IRQ_RA4M1)}
} IRQn_Type;

#include "cortex_m.h"

/* the clocks, the low power modes, the write protection (PRCR) */
${block('R_SYSTEM', [[0x00, 1, 'HOCOCR2'], [0x0c, 2, 'SBYCR'], [0x1c, 4, 'MSTPCRA'], [0x20, 4, 'SCKDIVCR'], [0x26, 1, 'SCKSCR'],
    [0x2a, 1, 'PLLCR'], [0x2b, 1, 'PLLCCR2'], [0x31, 1, 'MEMWAIT'], [0x32, 1, 'MOSCCR'], [0x36, 1, 'HOCOCR'], [0x38, 1, 'MOCOCR'],
    [0x3c, 1, 'OSCSF'], [0x3e, 1, 'CKOCR'], [0xa0, 1, 'OPCCR'], [0xa2, 1, 'MOSCWTCR'], [0xa5, 1, 'HOCOWTCR'], [0xaa, 1, 'SOPCCR'],
    [0xc0, 2, 'RSTSR1'], [0x3fe, 2, 'PRCR'], [0x410, 1, 'RSTSR0'], [0x411, 1, 'RSTSR2'], [0x413, 1, 'MOMCR'], [0x480, 1, 'SOSCCR'], [0x481, 1, 'SOMCR'],
    [0x490, 1, 'LOCOCR']])}
/* the module stops (MSTPCRA is R_SYSTEM's): a bit at 0 starts its module */
${block('R_MSTP', [[0, 4, 'MSTPCRB'], [4, 4, 'MSTPCRC'], [8, 4, 'MSTPCRD']])}
/* the flash cache */
${block('R_FCACHE', [[0, 2, 'FCACHEE'], [4, 2, 'FCACHEIV']])}
/* a port: PCNTR1 to PCNTR4, or their halves */
typedef struct {
  union { __IO uint32_t PCNTR1; struct { __IO uint16_t PODR, PDR; }; };   /* 0x0 */
  union { __I uint32_t PCNTR2; struct { __I uint16_t EIDR, PIDR; }; };    /* 0x4 */
  union { __O uint32_t PCNTR3; struct { __O uint16_t PORR, POSR; }; };    /* 0x8 */
  union { __IO uint32_t PCNTR4; struct { __IO uint16_t EORR, EOSR; }; };  /* 0xC */
} R_PORT0_Type;

/* the pins' functions: a pin's PmnPFS, or its low 16 bits (_HA) or 8 (_BY); written only after PWPR lets them */
typedef struct {
  struct {
    union {
      __IO uint32_t PmnPFS;
      struct { uint16_t RESERVED0; __IO uint16_t PmnPFS_HA; };
      struct { uint8_t RESERVED1[3]; __IO uint8_t PmnPFS_BY; };
    } PIN[16];
  } PORT[10];
} R_PFS_Type;
typedef struct { uint8_t RESERVED0[3]; __IO uint8_t PWPR; } R_PMISC_Type;

/* the interrupt controller's links: IELSR[n] gives IELn_IRQn its event (ELC_EVENT_…) */
${block('R_ICU', [[0, 1, 'IRQCR', 16], [0x300, 4, 'IELSR', 32]])}
/* the asynchronous general purpose timers */
${block('R_AGT0', [[0, 2, 'AGT'], [2, 2, 'AGTCMA'], [4, 2, 'AGTCMB'], [8, 1, 'AGTCR'], [9, 1, 'AGTMR1'], [10, 1, 'AGTMR2'],
    [12, 1, 'AGTIOC'], [13, 1, 'AGTISR'], [14, 1, 'AGTCMSR'], [15, 1, 'AGTIOSEL']])}
/* the general PWM timers: GPT320 and GPT321 (R_GPT0, R_GPT1) of 32 bits, GPT162 to GPT167 (R_GPT2 to R_GPT7) of 16.
 * GTCCR[]: A, B, C, E, D, F, as the part has them */
${block('R_GPT0', [...['GTWP', 'GTSTR', 'GTSTP', 'GTCLR', 'GTSSR', 'GTPSR', 'GTCSR', 'GTUPSR', 'GTDNSR', 'GTICASR', 'GTICBSR', 'GTCR', 'GTUDDTYC', 'GTIOR', 'GTINTAD',
    'GTST', 'GTBER'].map((r, k) => [4 * k, 4, r]), [0x48, 4, 'GTCNT'], [0x4c, 4, 'GTCCR', 6], [0x64, 4, 'GTPR'], [0x68, 4, 'GTPBR'], [0x88, 4, 'GTDTCR'], [0x8c, 4, 'GTDVU']])}
/* the 14-bit ADC: ADDR[n] channel n's result (AN000 to AN014, AN016 to AN025), ADANSA[n / 16]'s bit n % 16 selects it */
${block('R_ADC0', [[0, 2, 'ADCSR'], [4, 2, 'ADANSA', 2], [8, 2, 'ADADS', 2], [12, 1, 'ADADC'], [14, 2, 'ADCER'], [16, 2, 'ADSTRGR'], [18, 2, 'ADEXICR'],
    [20, 2, 'ADANSB', 2], [24, 2, 'ADDBLDR'], [26, 2, 'ADTSDR'], [28, 2, 'ADOCDR'], [30, 2, 'ADRD'], [32, 2, 'ADDR', 26], [0x7a, 1, 'ADDISCR'], [0x80, 2, 'ADGSPCR'],
    [0x84, 2, 'ADDBLDRA'], [0x86, 2, 'ADDBLDRB'], [0x8a, 1, 'ADHVREFCNT'], [0x8c, 1, 'ADWINMON'], [0x90, 2, 'ADCMPCR'], [0xdd, 1, 'ADSSTRL'], [0xde, 1, 'ADSSTRT'],
    [0xdf, 1, 'ADSSTRO'], [0xe0, 1, 'ADSSTR', 15]])}
/* the serial interfaces */
${block('R_SCI0', [[0, 1, 'SMR'], [1, 1, 'BRR'], [2, 1, 'SCR'], [3, 1, 'TDR'], [4, 1, 'SSR'], [5, 1, 'RDR'], [6, 1, 'SCMR'], [7, 1, 'SEMR'],
    [8, 1, 'SNFR'], [9, 1, 'SIMR1'], [10, 1, 'SIMR2'], [11, 1, 'SIMR3'], [12, 1, 'SISR'], [13, 1, 'SPMR'], [14, 2, 'TDRHL'], [16, 2, 'RDRHL'],
    [18, 1, 'MDDR'], [19, 1, 'DCCR'], [26, 2, 'CDR'], [28, 1, 'SPTR']])}
/* the I2C bus interfaces */
${block('R_IIC0', [...['ICCR1', 'ICCR2', 'ICMR1', 'ICMR2', 'ICMR3', 'ICFER', 'ICSER', 'ICIER', 'ICSR1', 'ICSR2'].map((r, k) => [k, 1, r]), [10, 1, 'SAR', 6], [16, 1, 'ICBRL'], [17, 1, 'ICBRH'], [18, 1, 'ICDRT'], [19, 1, 'ICDRR'],
    [22, 1, 'ICWUR'], [23, 1, 'ICWUR2']]).replace('__IO uint8_t SAR[6];', 'struct { __IO uint8_t L, U; } SAR[3];')}
/* the serial peripheral interfaces: SPDR by words (SPDCR's SPLW), SPDR_HA by halfwords, SPDR_BY by bytes (its SPBYT) */
${block('R_SPI0', [[0, 1, 'SPCR'], [1, 1, 'SSLP'], [2, 1, 'SPPCR'], [3, 1, 'SPSR'], [4, 4, 'SPDR'], [10, 1, 'SPBR'], [11, 1, 'SPDCR'], [12, 1, 'SPCKD'], [13, 1, 'SSLND'],
    [14, 1, 'SPND'], [15, 1, 'SPCR2'], [16, 2, 'SPCMD0']]).replace(/ {2}__IO uint32_t SPDR;/, '  union { __IO uint32_t SPDR; __IO uint16_t SPDR_HA; __IO uint8_t SPDR_BY; };')}
#define R_ICU     ((R_ICU_Type *) 0x40006000UL)
#define R_FCACHE  ((R_FCACHE_Type *) 0x4001C100UL)
#define R_SYSTEM  ((R_SYSTEM_Type *) 0x4001E000UL)
${[0, 1, 2, 3, 4, 5, 9].map((n) => `#define R_PORT${n}   ((R_PORT0_Type *) 0x${(0x40040000 + 0x20 * n).toString(16)}UL)`).join('\n')}
#define R_PFS     ((R_PFS_Type *) 0x40040800UL)
#define R_PMISC   ((R_PMISC_Type *) 0x40040D00UL)
#define R_MSTP    ((R_MSTP_Type *) 0x40047000UL)
#define R_ADC0    ((R_ADC0_Type *) 0x4005C000UL)
${[0, 1, 2, 9].map((n) => `#define R_SCI${n}    ((R_SCI0_Type *) 0x${(0x40070000 + 0x20 * n).toString(16)}UL)`).join('\n')}
${[0, 1].map((n) => `#define R_IIC${n}    ((R_IIC0_Type *) 0x${(0x40053000 + 0x100 * n).toString(16)}UL)`).join('\n')}
${[0, 1].map((n) => `#define R_SPI${n}    ((R_SPI0_Type *) 0x${(0x40072000 + 0x100 * n).toString(16)}UL)`).join('\n')}
${[0, 1, 2, 3, 4, 5, 6, 7].map((n) => `#define R_GPT${n}    ((R_GPT0_Type *) 0x${(0x40078000 + 0x100 * n).toString(16)}UL)`).join('\n')}
#define R_AGT0    ((R_AGT0_Type *) 0x40084000UL)
#define R_AGT1    ((R_AGT0_Type *) 0x40084100UL)

/* the events an IELSR takes */
${Object.entries(EVENTS).sort((a, b) => a[1] - b[1]).map(([n, v]) => `#define ELC_EVENT_${n} ${v}U`).join('\n')}

/* the bits: a block's every instance has its first's names (R_SCI0_SCR_TE_Msk is R_SCI2's too) */
${bits([
    ...of('R_SYSTEM_HOCOCR', { HCSTP: 0 }), ...of('R_SYSTEM_MOCOCR', { MCSTP: 0 }), ...of('R_SYSTEM_MEMWAIT', { MEMWAIT: 0 }),
    ...of('R_SYSTEM_OSCSF', { HOCOSF: 0, MOSCSF: 3, PLLSF: 5 }), ...of('R_SYSTEM_OPCCR', { OPCMTSF: 4 }), ...of('R_SYSTEM_RSTSR0', { PORF: 0 }), ...of('R_SYSTEM_RSTSR1', { SWRF: 2 }), ...of('R_SYSTEM_RSTSR2', { CWSF: 0 }), ...of('R_SYSTEM_PRCR', { PRC0: 0, PRC1: 1, PRC3: 3 }),
    ...of('R_FCACHE_FCACHEE', { FCACHEEN: 0 }), ...of('R_FCACHE_FCACHEIV', { FCACHEIV: 0 }),
    ...of('R_MSTP_MSTPCRB', { MSTPB8: 8, MSTPB9: 9, MSTPB18: 18, MSTPB19: 19, MSTPB22: 22, MSTPB29: 29, MSTPB30: 30, MSTPB31: 31 }), ...of('R_MSTP_MSTPCRD', { MSTPD2: 2, MSTPD3: 3, MSTPD5: 5, MSTPD6: 6, MSTPD16: 16 }),
    ...of('R_PMISC_PWPR', { PFSWE: 6, B0WI: 7 }),
    ...of('R_PFS_PORT_PIN_PmnPFS', { PODR: 0, PIDR: 1, PDR: 2, PCR: 4, NCODR: 6, ISEL: 14, ASEL: 15, PMR: 16 }),
    ...of('R_ICU_IELSR', { IR: 16, DTCE: 24 }),
    ...of('R_AGT0_AGTCR', { TSTART: 0, TCSTF: 1, TSTOP: 2, TEDGF: 4, TUNDF: 5, TCMAF: 6, TCMBF: 7 }),
    ...of('R_AGT0_AGTCMSR', { TCMEA: 0, TCMEB: 4 }),
    ...of('R_GPT0_GTWP', { WP: 0 }), ...of('R_GPT0_GTSSR', { CSTRT: 31 }), ...of('R_GPT0_GTPSR', { CSTOP: 31 }), ...of('R_GPT0_GTCSR', { CCLR: 31 }),
    ...of('R_GPT0_GTCR', { CST: 0 }), ...of('R_GPT0_GTUDDTYC', { UD: 0, UDF: 1, OADTYF: 18, OADTYR: 19, OBDTYF: 26, OBDTYR: 27 }),
    ...of('R_GPT0_GTIOR', { OADFLT: 6, OAHLD: 7, OAE: 8, OBDFLT: 22, OBHLD: 23, OBE: 24 }),
    ...of('R_GPT0_GTST', { TCFA: 0, TCFB: 1, TCFC: 2, TCFD: 3, TCFE: 4, TCFF: 5, TCFPO: 6, TCFPU: 7, TUCF: 15 }), ...of('R_GPT0_GTBER', { CCRSWT: 22 }),
    ...of('R_ADC0_ADCSR', { TRGE: 9, ADHSC: 10, ADST: 15 }), ...of('R_ADC0_ADADC', { AVEE: 7 }), ...of('R_ADC0_ADCER', { ACE: 5, DIAGLD: 10, DIAGM: 11, ADRFMT: 15 }),
    ...of('R_ADC0_ADEXICR', { TSSAD: 0, OCSAD: 1, TSSA: 8, OCSA: 9 }), ...of('R_ADC0_ADHVREFCNT', { LVSEL: 4, ADSLP: 7 }),
    ...of('R_SCI0_SMR', { STOP: 3, PM: 4, PE: 5, CHR: 6, CM: 7 }), ...of('R_SCI0_SCR', { TEIE: 2, RE: 4, TE: 5, RIE: 6, TIE: 7 }),
    ...of('R_SCI0_SSR', { TEND: 2, PER: 3, FER: 4, ORER: 5, RDRF: 6, TDRE: 7 }), ...of('R_SCI0_SEMR', { BRME: 2, ABCSE: 3, ABCS: 4, NFEN: 5, BGDM: 6 }),
    ...of('R_IIC0_ICCR1', { SDAI: 0, SCLI: 1, SDAO: 2, SCLO: 3, SOWP: 4, CLO: 5, IICRST: 6, ICE: 7 }), ...of('R_IIC0_ICCR2', { ST: 1, RS: 2, SP: 3, TRS: 5, MST: 6, BBSY: 7 }),
    ...of('R_IIC0_ICMR1', { BCWP: 3, MTWP: 7 }), ...of('R_IIC0_ICMR2', { TMOS: 0, TMOL: 1, TMOH: 2, DLCS: 7 }), ...of('R_IIC0_ICMR3', { ACKBR: 2, ACKBT: 3, ACKWP: 4, RDRFS: 5, WAIT: 6, SMBS: 7 }),
    ...of('R_IIC0_ICFER', { TMOE: 0, MALE: 1, NALE: 2, SALE: 3, NACKE: 4, NFE: 5, SCLE: 6 }), ...of('R_IIC0_ICSER', { SAR0E: 0, SAR1E: 1, SAR2E: 2, GCAE: 3, DIDE: 5, HOAE: 7 }),
    ...of('R_IIC0_ICIER', { TMOIE: 0, ALIE: 1, STIE: 2, SPIE: 3, NAKIE: 4, RIE: 5, TEIE: 6, TIE: 7 }), ...of('R_IIC0_ICSR1', { AAS0: 0, AAS1: 1, AAS2: 2, GCA: 3, DID: 5, HOA: 7 }),
    ...of('R_IIC0_ICSR2', { TMOF: 0, AL: 1, START: 2, STOP: 3, NACKF: 4, RDRF: 5, TEND: 6, TDRE: 7 }),
    ...of('R_SPI0_SPCR', { SPMS: 0, TXMD: 1, MODFEN: 2, MSTR: 3, SPEIE: 4, SPTIE: 5, SPE: 6, SPRIE: 7 }), ...of('R_SPI0_SPPCR', { SPLP: 0, SPLP2: 1, MOIFV: 4, MOIFE: 5 }),
    ...of('R_SPI0_SPSR', { OVRF: 0, IDLNF: 1, MODF: 2, PERF: 3, UDRF: 4, SPTEF: 5, SPRF: 7 }), ...of('R_SPI0_SPDCR', { SPRDTD: 4, SPLW: 5, SPBYT: 6 }),
    ...of('R_SPI0_SPCR2', { SPPE: 0, SPOE: 1, SPIIE: 2, PTE: 3, SCKASE: 4 }), ...of('R_SPI0_SPCMD0', { CPHA: 0, CPOL: 1, LSBF: 12, SPNDEN: 13, SLNDEN: 14, SCKDEN: 15 }),
  ])}
#define R_PFS_PORT_PIN_PmnPFS_PSEL_Pos 24U
#define R_AGT0_AGTMR1_TCK_Pos 4U
#define R_GPT0_GTWP_PRKEY_Pos 8U
#define R_GPT0_GTCR_MD_Pos 16U
#define R_GPT0_GTCR_TPCS_Pos 24U
#define R_GPT0_GTUDDTYC_OADTY_Pos 16U
#define R_GPT0_GTUDDTYC_OBDTY_Pos 24U
#define R_GPT0_GTIOR_GTIOA_Pos 0U
#define R_GPT0_GTIOR_GTIOB_Pos 16U
#define R_GPT0_GTBER_BD_Pos 0U
#define R_GPT0_GTBER_CCRA_Pos 16U
#define R_GPT0_GTBER_CCRB_Pos 18U
#define R_GPT0_GTBER_PR_Pos 20U
#define R_ADC0_ADCSR_ADCS_Pos 13U
#define R_ADC0_ADCER_ADPRC_Pos 1U
#define R_ADC0_ADCER_DIAGVAL_Pos 8U
#define R_ADC0_ADADC_ADC_Pos 0U
#define R_ADC0_ADHVREFCNT_HVSEL_Pos 0U
#define R_IIC0_ICMR1_CKS_Pos 4U
#define R_IIC0_ICMR2_SDDL_Pos 4U
#define R_SPI0_SPCMD0_BRDV_Pos 2U
#define R_SPI0_SPCMD0_SSLA_Pos 4U
#define R_SPI0_SPCMD0_SPB_Pos 8U

/* the pins' registers let, or kept from, being written (PWPR: B0WI off, then PFSWE) */
__STATIC_INLINE void R_PFS_Unlock(void) { R_PMISC->PWPR = 0; R_PMISC->PWPR = R_PMISC_PWPR_PFSWE_Msk; }
__STATIC_INLINE void R_PFS_Lock(void) { R_PMISC->PWPR = 0; R_PMISC->PWPR = R_PMISC_PWPR_B0WI_Msk; }

#endif
`;
