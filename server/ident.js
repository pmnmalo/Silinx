// A project's module names (its top and its simulation top, #1431): a plain HDL identifier, as XST takes it
// (VHDL extended identifiers are not used). The names go into run.sh and name the build's files
// (build/<top>.bit, <top>.ncd…): one that is not an identifier would name a path outside the project.
import { IDENT_RE } from '../core/ident.js';
export const IDENT = IDENT_RE;
export { topNameError } from '../core/ident.js';   // (the browser edition's too, #9761)
