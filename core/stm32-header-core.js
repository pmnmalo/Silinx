// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The STM32 programs' header of the Cortex-M core (#6647, phase 2): Silinx's own, written from ARM's ARMv7-M
// Architecture Reference Manual (B3.2-B3.4: the SCB, SysTick, the NVIC) and the Cortex-M3/M4 TRMs (the DWT, DEMCR),
// with the names CMSIS uses (SCB->VTOR, NVIC_EnableIRQ, SysTick_Config…), so that a course's register-level code reads
// the same; the families' headers (core/stm32-header-f1.js, -f4.js) include it. A C text, the build's silinx/cortex_m.h.

export const CORTEX_M_H = String.raw`/* Silinx's header of the Cortex-M core (#6647): the System Control Block, SysTick, the NVIC, the DWT's cycle
 * counter and the intrinsics, with CMSIS's names. Copyright 2026 Pedro Maló, AGPL-3.0-only (Silinx's own). */
#ifndef SILINX_CORTEX_M_H
#define SILINX_CORTEX_M_H
#include <stdint.h>

#define __I  volatile const
#define __O  volatile
#define __IO volatile
#define __STATIC_INLINE static inline __attribute__((always_inline))

/* The System Control Block, 0xE000ED00 */
typedef struct {
  __I  uint32_t CPUID;    /* 0x00 */
  __IO uint32_t ICSR;     /* 0x04 */
  __IO uint32_t VTOR;     /* 0x08 */
  __IO uint32_t AIRCR;    /* 0x0C */
  __IO uint32_t SCR;      /* 0x10 */
  __IO uint32_t CCR;      /* 0x14 */
  __IO uint8_t  SHP[12];  /* 0x18: the priorities of the system handlers 4-15 */
  __IO uint32_t SHCSR;    /* 0x24 */
  __IO uint32_t CFSR;     /* 0x28 */
  __IO uint32_t HFSR;     /* 0x2C */
  __IO uint32_t DFSR;     /* 0x30 */
  __IO uint32_t MMFAR;    /* 0x34 */
  __IO uint32_t BFAR;     /* 0x38 */
  __IO uint32_t AFSR;     /* 0x3C */
  __I  uint32_t PFR[2];   /* 0x40 */
  __I  uint32_t DFR;      /* 0x48 */
  __I  uint32_t ADR;      /* 0x4C */
  __I  uint32_t MMFR[4];  /* 0x50 */
  __I  uint32_t ISAR[5];  /* 0x60 */
  uint32_t RESERVED0[5];
  __IO uint32_t CPACR;    /* 0x88 */
} SCB_Type;

/* SysTick, 0xE000E010 */
typedef struct {
  __IO uint32_t CTRL;     /* 0x00 */
  __IO uint32_t LOAD;     /* 0x04 */
  __IO uint32_t VAL;      /* 0x08 */
  __I  uint32_t CALIB;    /* 0x0C */
} SysTick_Type;

/* The NVIC, 0xE000E100 */
typedef struct {
  __IO uint32_t ISER[8];  /* 0x000 */
  uint32_t RESERVED0[24];
  __IO uint32_t ICER[8];  /* 0x080 */
  uint32_t RESERVED1[24];
  __IO uint32_t ISPR[8];  /* 0x100 */
  uint32_t RESERVED2[24];
  __IO uint32_t ICPR[8];  /* 0x180 */
  uint32_t RESERVED3[24];
  __IO uint32_t IABR[8];  /* 0x200 */
  uint32_t RESERVED4[56];
  __IO uint8_t  IP[240];  /* 0x300: a byte per interrupt, its priority in the high bits */
  uint32_t RESERVED5[644];
  __O  uint32_t STIR;     /* 0xE00 */
} NVIC_Type;

/* The DWT's control and cycle counter, 0xE0001000; DEMCR (its TRCENA), 0xE000EDFC */
typedef struct {
  __IO uint32_t CTRL;     /* 0x00 */
  __IO uint32_t CYCCNT;   /* 0x04 */
} DWT_Type;
typedef struct {
  __IO uint32_t DHCSR;    /* 0x00 */
  __O  uint32_t DCRSR;    /* 0x04 */
  __IO uint32_t DCRDR;    /* 0x08 */
  __IO uint32_t DEMCR;    /* 0x0C */
} CoreDebug_Type;

#define SCS_BASE        0xE000E000UL
#define SysTick_BASE    (SCS_BASE + 0x0010UL)
#define NVIC_BASE       (SCS_BASE + 0x0100UL)
#define SCB_BASE        (SCS_BASE + 0x0D00UL)
#define CoreDebug_BASE  0xE000EDF0UL
#define DWT_BASE        0xE0001000UL
#define SCB             ((SCB_Type *) SCB_BASE)
#define SysTick         ((SysTick_Type *) SysTick_BASE)
#define NVIC            ((NVIC_Type *) NVIC_BASE)
#define DWT             ((DWT_Type *) DWT_BASE)
#define CoreDebug       ((CoreDebug_Type *) CoreDebug_BASE)

#define SCB_ICSR_PENDSVSET_Msk   (1UL << 28)
#define SCB_ICSR_PENDSVCLR_Msk   (1UL << 27)
#define SCB_ICSR_PENDSTSET_Msk   (1UL << 26)
#define SCB_ICSR_VECTACTIVE_Msk  0x1FFUL
#define SCB_AIRCR_VECTKEY_Pos    16U
#define SCB_AIRCR_PRIGROUP_Pos   8U
#define SCB_AIRCR_SYSRESETREQ_Msk (1UL << 2)
#define SCB_SCR_SLEEPONEXIT_Msk  (1UL << 1)
#define SCB_SCR_SLEEPDEEP_Msk    (1UL << 2)
#define SCB_SCR_SEVONPEND_Msk    (1UL << 4)
#define SCB_CCR_UNALIGN_TRP_Msk  (1UL << 3)
#define SCB_CCR_DIV_0_TRP_Msk    (1UL << 4)
#define SCB_CCR_STKALIGN_Msk     (1UL << 9)
#define SCB_SHCSR_MEMFAULTENA_Msk (1UL << 16)
#define SCB_SHCSR_BUSFAULTENA_Msk (1UL << 17)
#define SCB_SHCSR_USGFAULTENA_Msk (1UL << 18)
#define SCB_HFSR_FORCED_Msk      (1UL << 30)

#define SysTick_CTRL_ENABLE_Msk     (1UL << 0)
#define SysTick_CTRL_TICKINT_Msk    (1UL << 1)
#define SysTick_CTRL_CLKSOURCE_Msk  (1UL << 2)
#define SysTick_CTRL_COUNTFLAG_Msk  (1UL << 16)
#define SysTick_LOAD_RELOAD_Msk     0xFFFFFFUL

#define DWT_CTRL_CYCCNTENA_Msk      (1UL << 0)
#define CoreDebug_DEMCR_TRCENA_Msk  (1UL << 24)

/* the intrinsics */
__STATIC_INLINE void __enable_irq(void) { __asm volatile ("cpsie i" ::: "memory"); }
__STATIC_INLINE void __disable_irq(void) { __asm volatile ("cpsid i" ::: "memory"); }
__STATIC_INLINE void __enable_fault_irq(void) { __asm volatile ("cpsie f" ::: "memory"); }
__STATIC_INLINE void __disable_fault_irq(void) { __asm volatile ("cpsid f" ::: "memory"); }
__STATIC_INLINE void __NOP(void) { __asm volatile ("nop"); }
__STATIC_INLINE void __WFI(void) { __asm volatile ("wfi" ::: "memory"); }
__STATIC_INLINE void __WFE(void) { __asm volatile ("wfe" ::: "memory"); }
__STATIC_INLINE void __SEV(void) { __asm volatile ("sev"); }
__STATIC_INLINE void __DSB(void) { __asm volatile ("dsb 0xF" ::: "memory"); }
__STATIC_INLINE void __DMB(void) { __asm volatile ("dmb 0xF" ::: "memory"); }
__STATIC_INLINE void __ISB(void) { __asm volatile ("isb 0xF" ::: "memory"); }
__STATIC_INLINE void __BKPT(void) { __asm volatile ("bkpt #0"); }
__STATIC_INLINE uint32_t __get_PRIMASK(void) { uint32_t r; __asm volatile ("mrs %0, primask" : "=r" (r)); return r; }
__STATIC_INLINE void __set_PRIMASK(uint32_t v) { __asm volatile ("msr primask, %0" :: "r" (v) : "memory"); }
__STATIC_INLINE uint32_t __get_BASEPRI(void) { uint32_t r; __asm volatile ("mrs %0, basepri" : "=r" (r)); return r; }
__STATIC_INLINE void __set_BASEPRI(uint32_t v) { __asm volatile ("msr basepri, %0" :: "r" (v) : "memory"); }
__STATIC_INLINE uint32_t __get_CONTROL(void) { uint32_t r; __asm volatile ("mrs %0, control" : "=r" (r)); return r; }
__STATIC_INLINE void __set_CONTROL(uint32_t v) { __asm volatile ("msr control, %0" :: "r" (v) : "memory"); __ISB(); }
__STATIC_INLINE uint32_t __get_PSP(void) { uint32_t r; __asm volatile ("mrs %0, psp" : "=r" (r)); return r; }
__STATIC_INLINE void __set_PSP(uint32_t v) { __asm volatile ("msr psp, %0" :: "r" (v)); }
__STATIC_INLINE uint32_t __get_MSP(void) { uint32_t r; __asm volatile ("mrs %0, msp" : "=r" (r)); return r; }

/* the NVIC's and the SCB's functions: an interrupt's number its IRQn (the core's exceptions negative: SysTick_IRQn
 * -1…), __NVIC_PRIO_BITS bits of priority (the family's header defines both before it includes this one) */
__STATIC_INLINE void NVIC_EnableIRQ(int IRQn) { if (IRQn >= 0) NVIC->ISER[IRQn >> 5] = 1UL << (IRQn & 31); }
__STATIC_INLINE void NVIC_DisableIRQ(int IRQn) { if (IRQn >= 0) { NVIC->ICER[IRQn >> 5] = 1UL << (IRQn & 31); __DSB(); __ISB(); } }
__STATIC_INLINE uint32_t NVIC_GetEnableIRQ(int IRQn) { return IRQn >= 0 ? (NVIC->ISER[IRQn >> 5] >> (IRQn & 31)) & 1UL : 0; }
__STATIC_INLINE void NVIC_SetPendingIRQ(int IRQn) { if (IRQn >= 0) NVIC->ISPR[IRQn >> 5] = 1UL << (IRQn & 31); }
__STATIC_INLINE void NVIC_ClearPendingIRQ(int IRQn) { if (IRQn >= 0) NVIC->ICPR[IRQn >> 5] = 1UL << (IRQn & 31); }
__STATIC_INLINE uint32_t NVIC_GetPendingIRQ(int IRQn) { return IRQn >= 0 ? (NVIC->ISPR[IRQn >> 5] >> (IRQn & 31)) & 1UL : 0; }
__STATIC_INLINE uint32_t NVIC_GetActive(int IRQn) { return IRQn >= 0 ? (NVIC->IABR[IRQn >> 5] >> (IRQn & 31)) & 1UL : 0; }
__STATIC_INLINE void NVIC_SetPriority(int IRQn, uint32_t priority) {
  uint8_t p = (uint8_t) ((priority << (8U - __NVIC_PRIO_BITS)) & 0xFFUL);
  if (IRQn >= 0) NVIC->IP[IRQn] = p; else SCB->SHP[(IRQn & 0xF) - 4] = p;
}
__STATIC_INLINE uint32_t NVIC_GetPriority(int IRQn) {
  return (IRQn >= 0 ? NVIC->IP[IRQn] : SCB->SHP[(IRQn & 0xF) - 4]) >> (8U - __NVIC_PRIO_BITS);
}
__STATIC_INLINE void NVIC_SetPriorityGrouping(uint32_t group) {
  SCB->AIRCR = (0x5FAUL << SCB_AIRCR_VECTKEY_Pos) | ((group & 7UL) << SCB_AIRCR_PRIGROUP_Pos);
}
__STATIC_INLINE void NVIC_SystemReset(void) {
  __DSB();
  SCB->AIRCR = (0x5FAUL << SCB_AIRCR_VECTKEY_Pos) | (SCB->AIRCR & (7UL << SCB_AIRCR_PRIGROUP_Pos)) | SCB_AIRCR_SYSRESETREQ_Msk;
  __DSB();
  for (;;) __NOP();
}

/* SysTick every "ticks" clocks of the core, its interrupt on at the lowest priority: 0, or 1 when too many */
__STATIC_INLINE uint32_t SysTick_Config(uint32_t ticks) {
  if (ticks - 1UL > SysTick_LOAD_RELOAD_Msk) return 1UL;
  SysTick->LOAD = ticks - 1UL;
  NVIC_SetPriority(SysTick_IRQn, (1UL << __NVIC_PRIO_BITS) - 1UL);
  SysTick->VAL = 0UL;
  SysTick->CTRL = SysTick_CTRL_CLKSOURCE_Msk | SysTick_CTRL_TICKINT_Msk | SysTick_CTRL_ENABLE_Msk;
  return 0UL;
}

/* the core's clock in Hz (silinx/system.c: the reset's, which a program that changes the clock updates) and the set-up
 * before main (silinx/system.c's does nothing, and is weak: a program's own SystemInit replaces it) */
extern uint32_t SystemCoreClock;
void SystemInit(void);

#endif
`;
