-- Silinx design corpus: the program of neorv32's instruction memory, in place of its repository's (whose start-up alone is
-- longer than the comparison): a byte stored at each of a word's four offsets, the word read back and shown on gpio_o byte by
-- byte (#10399's fault left the bytes unwritten). As many words as the repository's, for the same memory.
-- Part of Silinx (AGPL-3.0-only); neorv32 is fetched, never committed.
library ieee;
use ieee.std_logic_1164.all;

package neorv32_imem_image is

type rom_t is array (0 to 255) of std_ulogic_vector(31 downto 0);
constant image_size_c : natural := 1024;
constant image_data_c : rom_t := (
x"800000b7", -- lui  x1, 0x80000  (the data memory)
x"fffc0137", -- lui  x2, 0xfffc0  (the GPIO)
x"a5a5a1b7", -- lui  x3, 0xa5a5a
x"5a518193", -- addi x3, x3, 1445  (0xa5a5a5a5)
x"0030a023", -- sw   x3, 0(x1)  (a known word)
x"01100213", -- addi x4, x0, 17
x"00408023", -- sb   x4, 0(x1)  (byte 0)
x"02200213", -- addi x4, x0, 34
x"004080a3", -- sb   x4, 1(x1)  (byte 1)
x"03300213", -- addi x4, x0, 51
x"00408123", -- sb   x4, 2(x1)  (byte 2)
x"04400213", -- addi x4, x0, 68
x"004081a3", -- sb   x4, 3(x1)  (byte 3)
x"0000a283", -- lw   x5, 0(x1)  (0x44332211)
x"00512223", -- sw   x5, 4(x2)  (byte 0 on gpio_o)
x"0082d293", -- srli x5, x5, 8
x"00512223", -- sw   x5, 4(x2)  (byte 1 on gpio_o)
x"0082d293", -- srli x5, x5, 8
x"00512223", -- sw   x5, 4(x2)  (byte 2 on gpio_o)
x"0082d293", -- srli x5, x5, 8
x"00512223", -- sw   x5, 4(x2)  (byte 3 on gpio_o)
x"0000006f", -- jal  x0, 0  (stays here)
others => (others => '0')
);

end package;
