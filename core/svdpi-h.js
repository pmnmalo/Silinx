// Silinx - IEEE 1800-2017 Annex I's svdpi.h, the DPI's header (#8852), in a module of its own: the DPI's runs
// (core/sv-dpi-c.js) and Check Syntax of the simulation's C (core/c-syntax.js, #8865) read it. Isomorphic.
// (IEEE 1800-2017 Annex I's svdpi.h, the part the DPI takes: its types, sv_0…sv_x, the open arrays' functions of one
// dimension (core/c-interp.js's svdpiCall); a project's own svdpi.h is read instead, #8852 part 3)
export const SVDPI_H = `#ifndef INCLUDED_SVDPI
#define INCLUDED_SVDPI
typedef unsigned char svBit;
typedef unsigned char svLogic;
typedef unsigned int svBitVecVal;
typedef struct { unsigned int aval; unsigned int bval; } svLogicVecVal;
typedef void *svOpenArrayHandle;
#define sv_0 0
#define sv_1 1
#define sv_z 2
#define sv_x 3
#define SV_PACKED_DATA_NELEMS(WIDTH) (((WIDTH) + 31) >> 5)
int svDimensions(const svOpenArrayHandle h);
int svSize(const svOpenArrayHandle h, int d);
int svLow(const svOpenArrayHandle h, int d);
int svHigh(const svOpenArrayHandle h, int d);
int svLeft(const svOpenArrayHandle h, int d);
int svRight(const svOpenArrayHandle h, int d);
int svIncrement(const svOpenArrayHandle h, int d);
void *svGetArrayPtr(const svOpenArrayHandle h);
void *svGetArrElemPtr1(const svOpenArrayHandle h, int indx1);
#endif
`;
