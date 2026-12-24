// @silinx/avr-gcc - the Arduino core, Wire and SPI archives of a clock the package has none for (#10430): its own are built for
// 16 MHz (build/precompile.mjs); a board's at another clock are compiled here from the package's sources by its own
// tools, the same way.

const SOURCES = [['Wire', /^arduino\/libraries\/Wire\/src\/.*\.(c|cpp)$/], ['SPI', /^arduino\/libraries\/SPI\/src\/.*\.(c|cpp)$/], ['core', /^arduino\/core\/.*\.(c|cpp|S)$/]];

/** The archives of `board` at the clock `fcpu`: { Wire.a, SPI.a, core.a } (their bytes), by the toolchain's { compile, run }; `files`
 *  the package's, `bytes(path)` one of them. */
export async function buildCore({ compile, run, files, bytes }, { board, fcpu }) {
  const made = {};
  for (const [name, own] of SOURCES) {
    let work = {};
    const objs = [], sources = files.filter((f) => own.test(f)).sort();
    for (const f of sources) work[f] = await bytes(f);
    for (const f of sources) {
      const obj = `${f.split('/').pop()}.o`, r = await compile(f, obj, work, { board, fcpu });
      if (!r.ok) throw new Error(`@silinx/avr-gcc: ${f} did not compile for ${board} at ${fcpu}\n${r.log}`);
      work = r.work;
      objs.push(obj);
    }
    const a = await run('ar', ['rcsD', `${name}.a`, ...objs], work);
    if (a.code !== 0) throw new Error(`@silinx/avr-gcc: ${name}.a for ${board} at ${fcpu}: ${a.log}`);
    made[`${name}.a`] = a.work[`${name}.a`];
  }
  return made;
}
