// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A MicroPython node's other files (#6098): the .py modules and the data files of its folder besides its program, at their
// places (lib/x.py at /lib/x.py), written on its file system before the program runs, as on the board once copied there
// (mpremote, Thonny), so that `import x` finds them. The simulated Pico's flash has no file system: a LittleFS on a block
// device in its RAM (MicroPython's own vfs.VfsLfs2, its documentation's RAMBlockDev) is mounted at / first; the ESP32's
// WebAssembly MicroPython has one of its own. CircuitPython's are on its CIRCUITPY drive (core/circuitpython-drive.js).
// Isomorphic module, no DOM.

import { VIEW_KINDS } from './drawing-kinds.js';

// a drawing of the node's folder (its program a generated .py, which is a module)
const DRAWING = new RegExp(`\\.(${VIEW_KINDS}|lab)\\.json$`, 'i');
/** Whether the path `rel` (in its node's folder) is one of a MicroPython node's files on its file system: a .py, .toml,
 *  .txt, .json or .csv, not a drawing nor its build folder's. */
export const isNodeFile = rel => /\.(py|toml|txt|json|csv)$/i.test(rel) && !DRAWING.test(rel) && !/^build\//i.test(rel);

/** A file's text (its bytes read as UTF-8). */
export const textOf = d => (typeof d === 'string' ? d : new TextDecoder().decode(d ?? new Uint8Array()));
// a Python string literal of `s`, ASCII only (\u and \U escapes: the raw REPL is typed byte by byte)
const pyString = s => JSON.stringify(s).replace(/[^\x00-\x7f]/gu, c => {
  const n = c.codePointAt(0);
  return n > 0xffff ? `\\U${n.toString(16).padStart(8, '0')}` : `\\u${n.toString(16).padStart(4, '0')}`;
});
// the RAM block device's blocks of 512 bytes: twice its files' (a block each at least: LittleFS's metadata and copies),
// at least 64 (32 KB)
const BLOCK = 512;
const blocksFor = files => Math.max(64, 2 * files.reduce((n, f) => n + Math.ceil((new TextEncoder().encode(textOf(f.data)).length + 1) / BLOCK) + 1, 0) + 16);

const RAM_FS = n => [
  'import vfs',
  'class _SilinxRam:',
  '    def __init__(self, n):',
  `        self.data = bytearray(${BLOCK} * n)`,
  '    def readblocks(self, b, buf, off=0):',
  `        a = b * ${BLOCK} + off`,
  '        buf[:] = self.data[a:a + len(buf)]',
  '    def writeblocks(self, b, buf, off=0):',
  `        a = b * ${BLOCK} + off`,
  '        self.data[a:a + len(buf)] = buf',
  '    def ioctl(self, op, arg):',
  `        if op == 4: return len(self.data) // ${BLOCK}`,
  `        if op == 5: return ${BLOCK}`,
  '        if op == 6: return 0',
  `_silinx_ram = _SilinxRam(${n})`,
  'vfs.VfsLfs2.mkfs(_silinx_ram)',
  'vfs.mount(vfs.VfsLfs2(_silinx_ram), "/")',
  'del _SilinxRam',
];

/**
 * The Python run before the program that writes the node's files `files` ([{ name (in its folder: lib/x.py), data }])
 * on its file system, their folders made first; `ram`: a LittleFS in its RAM mounted at / before (the Pico's). '' for none.
 */
export function nodeFilesSetup(files = [], { ram = false } = {}) {
  if (!files.length) return '';
  const dirs = [...new Set(files.flatMap(f => f.name.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))))].sort();
  return [
    'import os as _silinx_os',
    ...(ram ? RAM_FS(blocksFor(files)) : []),
    ...dirs.map(d => `try:\n    _silinx_os.mkdir(${pyString(`/${d}`)})\nexcept OSError:\n    pass`),
    ...files.map(f => `with open(${pyString(`/${f.name}`)}, "w") as _silinx_f:\n    _silinx_f.write(${pyString(textOf(f.data))})`),
    '_silinx_os.chdir("/")',   // (its program's folder the current one, as on the board)
    'del _silinx_os',
    '',
  ].join('\n');
}
