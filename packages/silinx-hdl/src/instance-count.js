// Silinx elaboration - the count of a design's instances (#10643): modules that each hold two of the next double them at
// each level, 64 levels deep at most, from a few lines. What the source writes is not limited: a netlist, as a Post-Route
// simulation elaborates, writes each of its cells (a full ECP5-85's or Artix-7's LUTs and flip-flops are more than 2**17), and
// a cell's model may hold instances of its own (Silinx's 488 models, one at most). So a design has at most FREE_INSTANCES
// instances, and PER_WRITTEN more for each instance written in its source, counted as they are elaborated. 2**17 small
// modules take about 3.5 s and 1.2 GB.
export const FREE_INSTANCES = 2 ** 17;
export const PER_WRITTEN = 16;
export const instancesMessage = (n, path) => `more than ${n} instances in the design's hierarchy, at ${path}`;
/** One instance more of the elaboration ctx, at path, `it` where the source writes it (none: the top): null, or past the
 *  limit its error (those left are not elaborated). */
export function countInstance(ctx, it, path) {
  const c = (ctx.instances ||= { all: 0, written: new Set() });
  c.all++;
  if (it) c.written.add(it);
  const most = FREE_INSTANCES + PER_WRITTEN * c.written.size;
  if (c.all <= most) return null;
  ctx.tooDeep = true;
  return instancesMessage(most, path);
}
