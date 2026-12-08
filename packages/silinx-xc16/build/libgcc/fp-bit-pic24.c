/* Silinx (@silinx/xc16, #7810): GCC's fp-bit.c for the PIC24, one function per object (FINE_GRAINED_LIBRARIES):
   FLOAT given for float's (SFmode: float and, by default, double), not for long double's (DFmode). */
#define FINE_GRAINED_LIBRARIES

/* != as XC16's own libraries do it: a NaN operand gives 0 (x != NaN is false), where fp-bit.c's gives 1 (IEEE's
   true); the other comparisons are IEEE's in both (build/oracle-libs.json: XC16's results; the project's choice, #7810). */
#if defined(L_ne_sf) || defined(L_ne_df)
#undef L_ne_sf
#undef L_ne_df
#define SILINX_NE
#endif

#include "config/fp-bit.c"

#ifdef SILINX_NE
CMPtype
_ne_f2 (FLO_type arg_a, FLO_type arg_b)
{
  fp_number_type a;
  fp_number_type b;
  FLO_union_type au, bu;

  au.value = arg_a;
  bu.value = arg_b;

  unpack_d (&au, &a);
  unpack_d (&bu, &b);

  if (isnan (&a) || isnan (&b))
    return 0;			/* XC16's: false, truth != 0 */

  return __fpcmp_parts (&a, &b);
}
#endif
