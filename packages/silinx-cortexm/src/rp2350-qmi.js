// silinx-cortexm - the RP2350's QMI, the flash's interface (#11271; the RP2350 datasheet's 12.14, the Pico SDK's
// hardware/regs/qmi.h): its direct mode, in which a program sends the flash its own commands. DIRECT_CSR (EN, BUSY,
// ASSERT_CS0N, ASSERT_CS1N, AUTO_CS0N, AUTO_CS1N, TXFULL, TXEMPTY, TXLEVEL, RXEMPTY, RXFULL, RXLEVEL, CLKDIV),
// DIRECT_TX (a byte or two, IWIDTH bits a clock, NOPUSH) and DIRECT_RX, each FIFO 4 deep, at CLKDIV's clock; a full
// DIRECT_RX holds the next transfer. The flash on CS0 answers what the SDK's start-up (boot2_w25q080: its quad enable
// read back) and flash_do_cmd ask: its status registers, their write enable, its JEDEC ID (Winbond's, its size's); another
// command (an erase or a program sent this way too: the boot ROM's functions do them, rp2350-bootrom.js) is said, its
// answer 0xFF, the flash as it was and never busy; CS1's is 0xFF too, where the Pico 2 has nothing. The other registers (the timing and the
// format of the reads in place, the address translation) keep what is written: the flash is read as memory whatever they say.
import { Registers } from './rp2350-periph.js';

const CSR = 0x00, TX = 0x04, RX = 0x08, DEPTH = 4;
const EN = 1, BUSY = 2, ASSERT_CS0N = 4, ASSERT_CS1N = 8, AUTO_CS0N = 0x40, AUTO_CS1N = 0x80;
const TXFULL = 0x400, TXEMPTY = 0x800, RXEMPTY = 0x10000, RXFULL = 0x20000;
const WRITABLE = 0xffc00000 | AUTO_CS0N | AUTO_CS1N | ASSERT_CS0N | ASSERT_CS1N | EN;
const DWIDTH = 1 << 18, NOPUSH = 1 << 20;
const WEL = 2, QE = 2;
// (the commands with nothing to answer: write disable, the resets, the exits of the continuous and quad modes, the wake-up)
const SILENT = new Set([0x04, 0x66, 0x99, 0xab, 0xf5, 0xff]);

export class Qmi extends Registers {
  constructor(soc) { super(soc, 'XIP_QMI', 0x400d0000); }

  reset() {
    super.reset();
    this.csr = 0x01800000;   // (CLKDIV 6)
    this.tx = [];            // the transfers not ended yet: { word, at (when written, ps) }
    this.rx = [];
    this.until = 0;          // the last transfer's end (ps), or when DIRECT_RX had room again
    this.command = null;     // the flash's command since its chip select went low: { op, n (the bytes since) }
    this.sr = [0, QE];       // the flash's status registers 1 and 2
  }

  // a transfer's time: its bits, IWIDTH's a clock, at clk_sys / CLKDIV (0: 256)
  lasts(word) {
    const bits = word & DWIDTH ? 16 : 8, width = [1, 2, 4, 4][(word >>> 16) & 3];
    return bits / width * ((this.csr >>> 22) & 0xff || 256) * this.soc.psPerCycle;
  }

  // the transfers ended by now; the one under way, if any, left first in `tx`
  settle() {
    const now = this.soc.time;
    while (this.tx.length) {
      const { word, at } = this.tx[0];
      if (this.rx.length >= DEPTH && !(word & NOPUSH)) break;
      // (an automatic chip select high again once nothing is left to send)
      if (at > this.until && !(this.csr & (ASSERT_CS0N | ASSERT_CS1N))) this.command = null;
      const end = Math.max(at, this.until) + this.lasts(word);
      if (end > now) return true;
      this.until = end;
      this.tx.shift();
      let v = this.exchange(word & 0xff);
      if (word & DWIDTH) v |= this.exchange((word >>> 8) & 0xff) << 8;
      if (!(word & NOPUSH)) this.rx.push(v);
    }
    return false;
  }

  // a byte to the flash and the one it answers at the same clocks
  exchange(byte) {
    if (!(this.csr & (ASSERT_CS0N | AUTO_CS0N))) return 0xff;
    if (!this.command) {
      this.command = { op: byte, n: 0 };
      if (byte === 0x06) this.sr[0] |= WEL;
      else if (byte === 0x04) this.sr[0] &= ~WEL;
      else if (![0x01, 0x05, 0x35, 0x9f].includes(byte) && !SILENT.has(byte)) {
        // (an erase or a program's write enable down again as once done, so that a program waiting for its end goes on)
        this.sr[0] &= ~WEL;
        this.soc.say(`XIP_QMI: the flash's command 0x${byte.toString(16).toUpperCase().padStart(2, '0')} in direct mode is not emulated: it answers 0xFF, the flash is as it was`, `qmi-${byte}`);
      }
      return 0xff;
    }
    const { op } = this.command, n = this.command.n++;
    if (op === 0x05) return this.sr[0];
    if (op === 0x35) return this.sr[1];
    if (op === 0x9f) return [0xef, 0x40, Math.log2(this.soc.flash.size)][n % 3];
    // (its status registers written: done at once, the write enable down again)
    if (op === 0x01 && n < 2 && (n || this.sr[0] & WEL)) this.sr[n] = n ? byte : byte & ~3;
    return 0xff;
  }

  read(off, peek) {
    if (off === CSR) {
      const under = this.settle(), waiting = this.tx.length - (under ? 1 : 0), got = this.rx.length;
      return (this.csr | (this.tx.length ? BUSY : 0) | (waiting ? 0 : TXEMPTY) | (waiting >= DEPTH ? TXFULL : 0) | waiting << 12
        | (got ? 0 : RXEMPTY) | (got >= DEPTH ? RXFULL : 0) | got << 18) >>> 0;
    }
    if (off === TX) return 0;
    if (off !== RX) return super.read(off);
    this.settle();
    if (peek) return this.rx[0] ?? 0;
    if (this.rx.length >= DEPTH && this.tx.length) this.until = this.soc.time;
    return this.rx.shift() ?? 0;
  }

  write(off, value) {
    if (off === CSR) {
      this.settle();
      const held = this.csr & (ASSERT_CS0N | ASSERT_CS1N);
      this.csr = (value & WRITABLE) >>> 0;
      if ((this.csr & (ASSERT_CS0N | ASSERT_CS1N)) !== held) this.command = null;
    } else if (off === TX) {
      const under = this.settle();
      if (this.csr & EN && this.tx.length - (under ? 1 : 0) < DEPTH) this.tx.push({ word: value, at: this.soc.time });
    } else if (off !== RX) super.write(off, value);
  }
}
