// The examples built by the Silinx toolchain on the Nexys2-1200's (the -500's and the Spartan-3E Starter Kit's:
// test/examples-nexys2.test.js; one file of both took 22 minutes in CI, #10331): test/examples-boards-lib.mjs.
import { boardTests } from './examples-boards-lib.mjs';

boardTests(['nexys2'], { variant: '1200' });
