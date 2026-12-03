// The examples built by the Silinx toolchain on the Nexys3's, and the iCE40's boards' (#6991: test/examples.test.js the Basys2's and the
// examples' own checks, each file within a test file's 15 minutes): test/examples-boards-lib.mjs.
import { boardTests, ice40BoardTests } from './examples-boards-lib.mjs';

boardTests(['nexys3']);
ice40BoardTests();
