# a stand-in for adepttool.device (test/fixtures/adepttool-stub/README.md): one board, or none (SILINX_ILA_STUB's boards: 0)
from adepttool.stubcfg import stub_config


class UnknownEndpointsError(Exception):
    pass


class Device:
    product_name = 'Digilent Basys2'

    def __init__(self, n=0):
        self.n = n
        # (its serial number as adepttool reads it: the EEPROM's 12 bytes, NUL-padded; server/adept-serials.js READ_SERIALS, #8484)
        self.serial_number = '10146A2B3C{:02X}'.format(0x4D + n).encode().ljust(12, b'\0')

    def close(self):
        pass

    def start(self):
        # (SILINX_ILA_STUB's unknown: the refusal of a board with other USB endpoints, #9550)
        if stub_config().get('unknown'):
            raise UnknownEndpointsError(stub_config()['unknown'])
        self.djtg_ports = [self.n]


def get_devices(ctx):
    cfg = stub_config()
    return [Device(n) for n in range(cfg.get('boards', 1))]
