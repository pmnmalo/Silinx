"""A stand-in for PYNQ (test/pynq-overlay.test.js, #9247): what the overlays Silinx writes use of it, with no board.

Silinx's own, none of PYNQ's code. The .hwh is read by what PYNQ 2.7's parser and 3.0's (pynqmetadata) each look for, and
a thing either needs and does not find is an error. The PL is an array of words; the IO PLL runs at 1000 MHz.
"""
import struct
from pathlib import Path
from xml.etree import ElementTree

IO_PLL_MHZ = 1000.0
LOG = []
MEMORY = {}
_drivers = {}


class _Clocks:
    _div = (1, 1)

    @property
    def fclk0_mhz(self):
        return IO_PLL_MHZ / (self._div[0] * self._div[1])

    @fclk0_mhz.setter
    def fclk0_mhz(self, mhz):
        n = round(IO_PLL_MHZ / mhz)
        self._div = next((n // d, d) for d in range(1, 64) if n % d == 0 and n // d <= 63)
        LOG.append(("fclk0", self.fclk0_mhz))


Clocks = _Clocks()


class MMIO:
    def __init__(self, base, length):
        self.base, self.length = base, length

    def _at(self, offset):
        assert offset % 4 == 0 and 0 <= offset < self.length, offset
        return self.base + offset

    def read(self, offset=0):
        return MEMORY.get(self._at(offset), 0)

    def write(self, offset, data):
        assert type(data) is int, type(data)
        assert 0 <= data < 1 << 32
        MEMORY[self._at(offset)] = data
        LOG.append(("write", offset, data))


class _Register(type):
    def __init__(cls, name, bases, attrs):
        super().__init__(name, bases, attrs)
        for vlnv in attrs.get("bindto", []):
            _drivers[vlnv] = cls


class DefaultIP(metaclass=_Register):
    def __init__(self, description):
        self.description = description
        self.mmio = MMIO(description["phys_addr"], description["addr_range"])


def _number(text):
    return int(text, 16 if text.startswith("0x") else 10)


def read_hwh(path):
    """The overlay's IPs and clocks; what both of PYNQ's parsers need, checked."""
    root = ElementTree.parse(path).getroot()
    assert [s.get("NAME") for s in root.iter("SYSTEMINFO")], "SYSTEMINFO"
    assert root.find("EXTERNALPORTS") is not None, "EXTERNALPORTS, a child of the root"
    modules = {}
    for m in root.iter("MODULE"):
        vendor, library, name, version = m.get("VLNV").split(":")
        major, minor = (int(x) for x in version.split("."))
        ports = {}
        for b in m.iter("BUSINTERFACE"):
            assert b.get("TYPE") in ("MASTER", "SLAVE") and b.get("VLNV").split(":")[2] == "aximm"
            assert not list(b.iter("PORTMAP"))
            ports[b.get("NAME")] = b.get("TYPE")
        assert m.find("PORTS") is not None
        modules[m.get("INSTANCE")] = (m, ports)
    ps = [m for m, _ in modules.values() if m.get("MODTYPE") == "processing_system7"]
    assert len(ps) == 1
    # (3.0 knows the PS by it, and finds none without it)
    assert [m for m, _ in modules.values() if m.get("IS_PL") == "FALSE"] == ps, "IS_PL"
    par = {p.get("NAME"): p.get("VALUE") for p in ps[0].findall("./PARAMETERS/*[@NAME][@VALUE]")}
    clocks = {}
    for i in range(4):
        assert par[f"PCW_FCLK{i}_PERIPHERAL_CLKSRC"]
        clocks[i] = {"enable": int(par[f"PCW_FPGA_FCLK{i}_ENABLE"]),
                     "divisors": tuple(int(par[f"PCW_FCLK{i}_PERIPHERAL_DIVISOR{j}"]) for j in (0, 1))}
        assert all(1 <= d <= 63 for d in clocks[i]["divisors"])
    ips = {}
    for r in ps[0].iter("MEMRANGE"):
        m, ports = modules[r.get("INSTANCE")]
        assert modules[ps[0].get("INSTANCE")][1][r.get("MASTERBUSINTERFACE")] == "MASTER"
        assert ports[r.get("SLAVEBUSINTERFACE")] == "SLAVE"
        assert r.get("MEMTYPE") == "REGISTER" and r.get("ADDRESSBLOCK")
        block, = m.iter("ADDRESSBLOCK")
        assert block.get("USAGE") == "register" and block.get("INTERFACE") in ports
        regs = {}
        for g in m.findall(".//REGISTERS/*[@NAME]"):
            value = {k: g.find(f'./PROPERTY/[@NAME="{k}"]').get("VALUE") for k in ("ADDRESS_OFFSET", "SIZE", "ACCESS", "DESCRIPTION")}
            regs[g.get("NAME")] = {"address_offset": _number(value["ADDRESS_OFFSET"]), "size": int(value["SIZE"]),
                                   "access": value["ACCESS"], "description": value["DESCRIPTION"]}
        base = int(r.get("BASEVALUE"), 16)
        ips[m.get("FULLNAME").lstrip("/")] = {"type": m.get("VLNV"), "phys_addr": base,
                                              "addr_range": int(r.get("HIGHVALUE"), 16) - base + 1, "registers": regs}
    return ips, clocks


def read_bit(data):
    """The length of the bitstream's words by its .bit's header, field after field."""
    at = 2 + struct.unpack(">H", data[:2])[0] + 2
    while data[at] != 0x65:
        assert data[at] in (0x61, 0x62, 0x63, 0x64), hex(data[at])
        size = struct.unpack(">H", data[at + 1:at + 3])[0]
        data[at + 3:at + 3 + size].decode("ascii")
        at += 3 + size
    size = struct.unpack(">I", data[at + 1:at + 5])[0]
    assert at + 5 + size == len(data) and size % 4 == 0
    return size


class Overlay:
    def __init__(self, bitfile, download=True):
        path = Path(bitfile)
        assert path.is_absolute()
        self.ip_dict, self.clock_dict = read_hwh(path.with_suffix(".hwh"))
        self._bytes = read_bit(path.read_bytes())
        if download:
            LOG.append(("download", path.name))
            Clocks._div = self.clock_dict[0]["divisors"]
            LOG.append(("divisors", Clocks.fclk0_mhz))

    def __getattr__(self, key):
        d = self.__dict__["ip_dict"][key]
        return _drivers.get(d["type"], DefaultIP)(d)
