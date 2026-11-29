#!/usr/bin/env python3
"""Byte-exact `zipalign -p 4` replacement (no Android SDK required).

Aligns every uncompressed entry's data offset to a 4-byte boundary by inserting
padding into its local extra field, then writes a correct central directory.
All other bytes are copied verbatim, so compressed data (and its CRC) stays
intact.
"""
import struct
import sys

EOCD_SIG = 0x06054b50
CEN_SIG = 0x02014b50
LOC_SIG = 0x04034b50


def _u32(b, o):
    return struct.unpack_from('<I', b, o)[0]


def _u16(b, o):
    return struct.unpack_from('<H', b, o)[0]


def align(src, dst, align=4):
    data = open(src, 'rb').read()
    eocd = data.rfind(struct.pack('<I', EOCD_SIG))
    if eocd < 0:
        raise SystemExit('not a zip: ' + src)
    cd_count = _u16(data, eocd + 10)
    cd_size = _u32(data, eocd + 12)
    cd_off = _u32(data, eocd + 16)

    # read the central directory
    entries = []
    p = cd_off
    for _ in range(cd_count):
        if _u32(data, p) != CEN_SIG:
            raise SystemExit('bad central directory at %d' % p)
        name_len = _u16(data, p + 28)
        extra_len = _u16(data, p + 30)
        comment_len = _u16(data, p + 32)
        local_off = _u32(data, p + 42)
        name = data[p + 46:p + 46 + name_len].decode('cp437')
        entries.append({'raw': data[p:p + 46 + name_len + extra_len + comment_len],
                        'name': name, 'local_off': local_off,
                        'method': _u16(data, p + 10)})
        p += 46 + name_len + extra_len + comment_len

    out = bytearray()
    new_cd = bytearray()
    for e in entries:
        lo = e['local_off']
        if _u32(data, lo) != LOC_SIG:
            raise SystemExit('bad local header for ' + e['name'])
        name_len = _u16(data, lo + 26)
        extra_len = _u16(data, lo + 28)
        head_end = lo + 30 + name_len
        extra = data[head_end:head_end + extra_len]
        comp = _u16(data, lo + 8)
        csize = _u32(data, lo + 18)
        payload = data[head_end + extra_len:head_end + extra_len + csize]

        new_local_off = len(out)
        pad = b''
        if comp == 0:                      # stored -> aligned
            need = (align - ((new_local_off + 30 + name_len + extra_len) % align)) % align
            pad = b'\x00' * need
        new_extra = extra + pad
        header = bytearray(data[lo:lo + 30 + name_len + extra_len])
        struct.pack_into('<H', header, 28, len(new_extra))
        out += header[:30 + name_len]
        out += new_extra
        out += payload

        # rebuild the central directory record: local extra padding is NOT
        # carried over (the CD has its own extra field), only offset/lengths change
        cd_extra = e['raw'][46 + _u16(e['raw'], 28):46 + _u16(e['raw'], 28) + _u16(e['raw'], 30)]
        rec = bytearray(e['raw'][:46 + _u16(e['raw'], 28)])
        rec += cd_extra
        rec += e['raw'][46 + _u16(e['raw'], 28) + _u16(e['raw'], 30):]
        struct.pack_into('<I', rec, 42, new_local_off)
        new_cd += rec

    cd_start = len(out)
    out += new_cd
    out += struct.pack('<IHHHHIIH', EOCD_SIG, 0, 0, cd_count, cd_count,
                       len(new_cd), cd_start, 0)
    open(dst, 'wb').write(out)
    return len(out)


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('-') and not a.isdigit()]
    a = int(next((x for x in sys.argv[1:] if x.isdigit()), '4'))
    if len(args) < 2:
        raise SystemExit('usage: zipalign.py -f -p 4 in.apk out.apk')
    size = align(args[0], args[1], a)
    print('aligned %s -> %s (%d bytes)' % (args[0], args[1], size))
