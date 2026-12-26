----------------------------------------------------------------------------------
-- Silinx example (micro80): the memory's first contents, the program of the Intel 8080, hand-assembled.
-- Each line: its bytes, then their address and their instruction.
--   the switches: two numbers of 4 bits, SW7..SW4 and SW3..SW0; their product on the display, in decimal
--   the tick (a flag of the hardware, 8 times a second): the LEDs count them, in a variable in memory
----------------------------------------------------------------------------------
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;

package program_pkg is
    type memory_t is array (0 to 1023) of STD_LOGIC_VECTOR (7 downto 0);

    constant PROGRAM_BYTES : memory_t := (
        X"31", X"00", X"04",        -- 0000        LXI  SP,0400h   the stack: the top of the memory, going down
        X"3E", X"00",               -- 0003        MVI  A,0
        X"32", X"00", X"03",        -- 0005        STA  0300h      the count of ticks: 0
                                    --             main:
        X"DB", X"00",               -- 0008        IN   0          the switches
        X"47",                      -- 000A        MOV  B,A
        X"E6", X"0F",               -- 000B        ANI  0Fh
        X"4F",                      -- 000D        MOV  C,A        C: SW3..SW0
        X"78",                      -- 000E        MOV  A,B
        X"0F", X"0F", X"0F", X"0F", -- 000F        RRC  (4 times)
        X"E6", X"0F",               -- 0013        ANI  0Fh
        X"47",                      -- 0015        MOV  B,A        B: SW7..SW4
        X"CD", X"37", X"00",        -- 0016        CALL mul        A = B * C
        X"CD", X"4D", X"00",        -- 0019        CALL bcd        D, E = A's decimal digits
        X"7A",                      -- 001C        MOV  A,D
        X"D3", X"00",               -- 001D        OUT  0          the display's left two digits
        X"7B",                      -- 001F        MOV  A,E
        X"D3", X"01",               -- 0020        OUT  1          the display's right two digits
        X"DB", X"01",               -- 0022        IN   1          the tick's flag
        X"E6", X"01",               -- 0024        ANI  01h
        X"CA", X"08", X"00",        -- 0026        JZ   main
        X"D3", X"03",               -- 0029        OUT  3          clears the flag
        X"3A", X"00", X"03",        -- 002B        LDA  0300h
        X"3C",                      -- 002E        INR  A
        X"32", X"00", X"03",        -- 002F        STA  0300h
        X"D3", X"02",               -- 0032        OUT  2          the LEDs
        X"C3", X"08", X"00",        -- 0034        JMP  main
                                    --             mul: A = B * C, shifting and adding, 4 bits
        X"1E", X"00",               -- 0037        MVI  E,0        the product so far
        X"16", X"04",               -- 0039        MVI  D,4        the bits left
        X"79",                      -- 003B loop:  MOV  A,C
        X"0F",                      -- 003C        RRC             the multiplier's next bit, into the carry
        X"4F",                      -- 003D        MOV  C,A
        X"D2", X"44", X"00",        -- 003E        JNC  skip
        X"7B",                      -- 0041        MOV  A,E
        X"80",                      -- 0042        ADD  B
        X"5F",                      -- 0043        MOV  E,A
        X"78",                      -- 0044 skip:  MOV  A,B
        X"87",                      -- 0045        ADD  A          the multiplicand times 2
        X"47",                      -- 0046        MOV  B,A
        X"15",                      -- 0047        DCR  D
        X"C2", X"3B", X"00",        -- 0048        JNZ  loop
        X"7B",                      -- 004B        MOV  A,E
        X"C9",                      -- 004C        RET
                                    --             bcd: D = F (blank), hundreds; E = tens, units
        X"16", X"F0",               -- 004D        MVI  D,0F0h
        X"FE", X"64",               -- 004F hund:  CPI  100
        X"DA", X"5A", X"00",        -- 0051        JC   tens
        X"D6", X"64",               -- 0054        SUI  100
        X"14",                      -- 0056        INR  D
        X"C3", X"4F", X"00",        -- 0057        JMP  hund
        X"1E", X"00",               -- 005A tens:  MVI  E,0
        X"FE", X"0A",               -- 005C ten:   CPI  10
        X"DA", X"6C", X"00",        -- 005E        JC   done
        X"D6", X"0A",               -- 0061        SUI  10
        X"F5",                      -- 0063        PUSH PSW        A kept on the stack while E is counted
        X"7B",                      -- 0064        MOV  A,E
        X"C6", X"10",               -- 0065        ADI  10h
        X"5F",                      -- 0067        MOV  E,A
        X"F1",                      -- 0068        POP  PSW
        X"C3", X"5C", X"00",        -- 0069        JMP  ten
        X"B3",                      -- 006C done:  ORA  E
        X"5F",                      -- 006D        MOV  E,A
        X"C9",                      -- 006E        RET
        others => X"00");
end program_pkg;
