#include "board.h"

static unsigned count = 0x01020303;

unsigned next(void) { return ++count; }
