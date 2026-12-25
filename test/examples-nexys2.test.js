// The examples built by the Silinx toolchain on the Nexys2-500's (the -1200's: test/examples-nexys2-1200.test.js, #10331; #6991: test/examples.test.js the Basys2's and the
// examples' own checks, each file within a test file's 15 minutes): test/examples-boards-lib.mjs. The Spartan-3E Starter Kit's
// (the Nexys2-500's XC3S500E-FG320): test/examples-s3e-kit.test.js.
import { boardTests } from './examples-boards-lib.mjs';

boardTests(['nexys2'], { variant: '500' });
