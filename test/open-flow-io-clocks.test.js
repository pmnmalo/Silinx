// The Spartan-3E's DCMs and global buffers through the whole open flow (test/fixtures/open-flow), each to a complete
// bitstream with no warning; split from test/open-flow-io.test.js, 17 minutes in CI, and run beside it (#10331). The
// fixtures and their settings: FEATURES in test/open-flow-lib.mjs.
import { testFeatures } from './open-flow-lib.mjs';

testFeatures(['DCM', 'BUFGMUX']);
