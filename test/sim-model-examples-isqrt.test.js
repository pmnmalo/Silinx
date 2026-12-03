// The examples' test benches on their Post-Translate and Post-Map Simulation Models (#121): isqrt's, uart's and lock's, in a file of their own
// (#6991: a test file within 15 minutes; the others in test/sim-model-examples.test.js and its neighbours).
import { exampleModelTests } from './sim-model-lib.mjs';

exampleModelTests(['isqrt-fpga', 'uart-fpga', 'lock-fpga']);
