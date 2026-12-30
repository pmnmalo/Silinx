// Silinx - the machines a bench device whose engine is QEMU may be (#5501, docs/SPECIFICATION.md "OS-based devices"): a
// fixed table, each with its program, the image files it takes, and its arguments, built here alone. Nothing of a project
// becomes an argument but its image files' paths, checked and resolved before (server/qemu-run.js), their commas doubled
// as QEMU reads them. Every machine starts with no default device, no user's configuration, no network card, no display, its
// CPU stopped until Silinx says so, its images never written (-snapshot: the writes go to temporary files), QMP on the
// process's own pipes and one UART on a socket of a private folder.
// The machines' arguments are their documentation's: Espressif's for the ESP32 and the ESP32-C3, QEMU's xlnx-zynq page for the Zynq.

const MB = 1 << 20;
const power2 = n => n > 0 && Number.isInteger(Math.log2(n));

// an Espressif chip's: its QEMU's machine, its whole flash in one image (the ESP32-S3's is not here: that QEMU has no ADC of
// it, whose conversion MicroPython's firmware waits for as it starts, for ever, #9773)
const espressif = (machine, chip, program) => ({
  name: `${chip} (Espressif's QEMU)`, program, espressif: true, uart: 0,
  files: { flash: { label: 'flash image', sizeProblem: n => ([2, 4, 8, 16].some(m => n === m * MB) ? null : 'a flash image of 2, 4, 8 or 16 MB (esptool.py merge_bin --fill-flash-size)') } },
  args: f => ['-machine', machine, '-drive', `file=${f.flash},if=mtd,format=raw`],
});

/** id -> { name, program, espressif (its own QEMU, never the upstream one), files: { role: { label, sizeProblem(bytes) } },
 *  args(files) (its own arguments: a role's path for an option's value, `<role>Path` for an argument of its own), uart
 *  (its console's UART: those before it are left unconnected) }. */
export const QEMU_MACHINES = Object.freeze({
  esp32: espressif('esp32', 'ESP32', 'qemu-system-xtensa'),
  esp32c3: espressif('esp32c3', 'ESP32-C3', 'qemu-system-riscv32'),
  'zynq-7000': {
    // (the ZC702's console, Linux's ttyPS0, is QEMU's second UART: its documentation's `-serial null -serial …`)
    name: 'Zynq-7000 with Linux', program: 'qemu-system-arm', espressif: false, uart: 1,
    files: {
      kernel: { label: 'kernel (uImage)' },
      dtb: { label: 'device tree (.dtb)' },
      sd: { label: 'SD card image', sizeProblem: n => (power2(n) ? null : 'an SD card image whose size is a power of two (qemu-img resize)') },
    },
    args: f => ['-machine', 'xilinx-zynq-a9', '-m', '1G', '-kernel', f.kernelPath, '-dtb', f.dtbPath,
      '-append', 'console=ttyPS0,115200 root=/dev/mmcblk0p2 rw rootwait', '-drive', `file=${f.sd},if=sd,format=raw`],
  },
});

/** A path inside an option's comma-separated value: its commas doubled (QEMU's rule). */
export const optionPath = p => String(p).replaceAll(',', ',,');

/** The arguments of the machine `id` with its files ({ role: absolute path }) and its UART's socket `serial`. */
export function qemuArgs(id, files, serial) {
  const m = QEMU_MACHINES[id];
  if (!m) throw new Error(`no QEMU machine '${id}' (${Object.keys(QEMU_MACHINES).join(', ')})`);
  const f = {};
  for (const role of Object.keys(m.files)) { f[role] = optionPath(files[role]); f[`${role}Path`] = String(files[role]); }
  return [
    '-nodefaults', '-no-user-config', '-display', 'none', '-nic', 'none', '-snapshot', '-S',
    '-chardev', 'stdio,id=qmp,signal=off', '-mon', 'chardev=qmp,mode=control',
    '-chardev', `socket,id=uart,path=${optionPath(serial)},server=off`,
    ...Array(m.uart).fill(['-serial', 'null']).flat(), '-serial', 'chardev:uart',
    ...m.args(f),
  ];
}
