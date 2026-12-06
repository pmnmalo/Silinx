// The EDGE Spartan 6's examples (its XC6SLX9 in TQG144), their routed designs simulated against their netlists (#7577):
// test/examples-s6-sim-lib.mjs.
import { simTests } from './examples-s6-sim-lib.mjs';

simTests({ board: 'edge-spartan6' }, 'EDGE Spartan 6');
