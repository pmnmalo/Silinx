# A simulated Digilent Adept board behind a stand-in for python-libusb1, for test/adepttool-usb.test.js (#9550): the
# adepttool/device.py given (rebuilt from scripts/adepttool-silinx.patch) drives it, every USB call logged.
# usage: adept-usb-fake.py <device.py> <layout: basys2 | fx2 | other | none>   → a JSON line { calls, read, error }
import json
import sys
import types

LAYOUTS = {   # the endpoints: address, packet size (bulk); their roles: command, reply, data out, data in
    'basys2': ([(0x01, 16), (0x82, 16), (0x03, 64), (0x84, 64)], (0x01, 0x82, 0x03, 0x84)),
    'fx2': ([(0x01, 64), (0x81, 64), (0x02, 512), (0x86, 512)], (0x01, 0x81, 0x02, 0x86)),
    'other': ([(0x01, 64), (0x81, 64), (0x05, 512)], (0x01, 0x81, 0x05, None)),
    'none': ([], (None, None, None, None)),
}
endpoints, (COMMAND, REPLY, DATA_OUT, DATA_IN) = LAYOUTS[sys.argv[2]]
calls = []


class Endpoint:
    def __init__(self, address, size):
        self.getAddress, self.getMaxPacketSize, self.getAttributes = lambda: address, lambda: size, lambda: 2


class Setting(list):
    def getNumber(self):
        return 0

    def getAlternateSetting(self):
        return 0


class Transfer:
    def setBulk(self, endpoint, data, callback):
        self.endpoint, self.data, self.callback = endpoint, data, callback

    def submit(self):
        board.check(self.endpoint)
        incoming = self.endpoint == DATA_IN
        calls.append('stream {:02x} {}'.format(self.endpoint, self.data if incoming else bytes(self.data).hex()))
        self.buffer = bytes(range(1, self.data + 1)) if incoming else self.data
        board.queue.append(self)

    def getStatus(self):
        return 0

    def getActualLength(self):
        return len(self.buffer)

    def getBuffer(self):
        return self.buffer


class Board:
    """The device and its handle: the identity's control requests, the commands' replies, the streams' counts."""
    def __init__(self):
        self.replies, self.queue, self.counts = [], [], b''

    getVendorID = staticmethod(lambda: 0x1443)
    getProductID = staticmethod(lambda: 0x0007)

    def open(self):
        return self

    def iterSettings(self):
        return iter([Setting(Endpoint(*e) for e in endpoints)])

    def claimInterface(self, n):
        calls.append('claim {}'.format(n))

    def controlRead(self, kind, request, value, index, length):
        calls.append('control {:02x} {}'.format(request, length))
        return (1).to_bytes(length, 'little') if request == 0xe7 else bytes(length)   # (the capabilities: JTAG)

    def check(self, endpoint):
        if endpoint not in [a for a, _ in endpoints]:
            raise RuntimeError('LIBUSB_ERROR_NOT_FOUND: endpoint {:02x}'.format(endpoint))

    def getTransfer(self):
        return Transfer()

    def bulkWrite(self, endpoint, data):
        self.check(endpoint)
        assert endpoint == COMMAND
        calls.append('out {:02x} {}'.format(endpoint, data.hex()))
        app, cmd, p = data[1], data[2], data[4:]
        status, rest = 0, b''
        if (app, cmd) == (0, 3) or (app, cmd) == (1, 2):   # the system's reset, the power's capabilities
            rest = bytes(4)
        elif (app, cmd) == (2, 2):   # the JTAG ports: one
            rest = b'\x01' if p[0] == 1 else b'\x01\x01\x00\x00\x00'
        elif app == 2 and cmd & 0x80:   # a stream's end: its counts
            status, rest = self.counts
        elif app == 2 and cmd == 8:   # PUT_TDI_BITS: bits sent, and received when read
            self.counts = (0xc0, p[2:6] * 2) if p[0] else (0x80, p[2:6])
        elif app == 2 and cmd == 9:   # GET_TDO_BITS
            self.counts = (0x40, p[2:6])
        self.replies.append(bytes([len(rest) + 1, status]) + rest)

    def bulkRead(self, endpoint, length):
        self.check(endpoint)
        assert endpoint == REPLY
        calls.append('in {:02x} {}'.format(endpoint, length))
        return self.replies.pop(0)


class Context:
    def getDeviceList(self):
        return [board]

    def handleEvents(self):
        x = board.queue.pop(0)
        x.callback(x)


board = Board()
sys.modules['usb1'] = types.ModuleType('usb1')
sys.modules['usb1'].TRANSFER_COMPLETED = 0
device = types.ModuleType('device')
with open(sys.argv[1], encoding='utf8') as f:
    exec(compile(f.read(), sys.argv[1], 'exec'), device.__dict__)

read, error = [], None
try:
    dev = device.get_devices(Context())[0]
    dev.start()
    port = dev.djtg_ports[0]
    port.enable()
    port.put_tdi_bits(False, True, 12, b'\xaa\x05')
    read.append(bytes(port.put_tdi_bits(True, False, 16, b'\x12\x34')).hex())
    read.append(bytes(port.get_tdo_bits(False, False, 32)).hex())
    port.disable()
except Exception as e:
    error = '{}: {}'.format(type(e).__name__, e)
print(json.dumps({'calls': calls, 'read': read, 'error': error}))
