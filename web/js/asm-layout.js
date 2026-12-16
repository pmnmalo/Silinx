// The ASM chart editor's Arrange (#405: out of mountAsmEditor in asm-editor.js): the layout of core/asm-arrange.js
// arrangeAsm (#8614: the editor's and the MCP's), the boxes sized as the editor draws them.
import { nodeSize } from './asm-editor.js';

/** { autoArrange } of mountAsmEditor (M(), destroyed(): its current values). */
export function mountAsmLayout(ctx) {
  const { M, commit, destroyed, fit } = ctx;

  // ---------------------------------------------------------------------------- layout
  // Arrange: the layout used for charts extracted from HDL (state blocks top-down in BFS order,
  // every-cycle blocks in a column on the right), or a layered layout
  async function autoArrange() {
    if (!M().nodes.length) return;
    const { arrangeAsm } = await import('/core/asm-arrange.js');
    if (destroyed()) return;
    arrangeAsm(M(), nodeSize);
    commit();
    fit();
  }

  return { autoArrange };
}
