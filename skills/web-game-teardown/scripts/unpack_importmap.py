#!/usr/bin/env python3
"""Unpack a single-file web game (an HTML page that inlines its code and assets) into
plain files you can read. Never executes anything from the page.

What it handles:
  * <script type="importmap"> entries whose targets are data: URLs (base64 or percent-encoded)
    -> written under OUT/modules/<import key>
  * every other data: URL in the page (inline JSON manifests, <img src>, CSS url(), audio)
    -> elided from OUT/shell.html; with --extract-assets also written to OUT/assets/
  * a size report: modules by folder and assets by MIME type
  * import keys that map to the same file name (e.g. '@g/x.js' and 'g/x.js', or the same key
    in two scopes) get a numbered suffix instead of overwriting each other, with a warning

Usage (run with -I so nothing in the current directory is imported):
  python3 -I unpack_importmap.py page.html OUT_DIR [--extract-assets]
"""
import base64
import collections
import json
import os
import re
import sys
import urllib.parse

DATA_URL = re.compile(r'data:([\w/+.-]+)((?:;[\w=.+-]+)*?)(;base64)?,([A-Za-z0-9+/=%._~-]{64,})')
EXT = {
    'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'image/png': 'png', 'image/jpeg': 'jpg',
    'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'application/json': 'json',
    'text/javascript': 'js', 'application/javascript': 'js', 'font/woff2': 'woff2', 'application/wasm': 'wasm',
}


def decode(meta_b64, payload):
    if not meta_b64:
        return urllib.parse.unquote_to_bytes(payload)
    data = re.sub(r'\s+', '', payload)
    return base64.b64decode(data + '=' * (-len(data) % 4))   # bundlers sometimes drop the padding


def safe_path(key):
    """Map an import key like '@pc/src/game/x.js' or 'https://cdn/x.js' to a relative path."""
    key = re.sub(r'^[a-z]+://', '', key).lstrip('/').replace('@', '')
    parts = [p for p in key.split('/') if p not in ('', '.', '..')]
    path = '/'.join(parts) or 'index'
    # a trailing slash, or a bare name with no extension ('lib', 'three'), is stored as
    # <name>/_index, so a key like 'lib/x.js' can sit beside it without a file/folder clash
    if key.endswith('/') or '.' not in path.rsplit('/', 1)[-1]:
        path += '/_index'
    return path


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    src, out = sys.argv[1], sys.argv[2]
    extract = '--extract-assets' in sys.argv
    html = open(src, encoding='utf-8', errors='replace').read()
    os.makedirs(out, exist_ok=True)

    modules, external = [], []
    seen_paths = set()
    for m in re.finditer(r'<script[^>]*type=["\']importmap["\'][^>]*>(.*?)</script>', html, re.S | re.I):
        try:
            imap = json.loads(m.group(1))
        except json.JSONDecodeError as e:
            print(f'warning: an import map is not valid JSON ({e}); skipped')
            continue
        for scope in [imap.get('imports', {})] + list(imap.get('scopes', {}).values()):
            for key, url in scope.items():
                dm = re.match(r'data:([\w/+.-]+)((?:;[\w=.+-]+)*?)(;base64)?,(.*)$', url, re.S)
                if not dm:
                    external.append((key, url))
                    continue
                raw = decode(dm.group(3), dm.group(4))
                rel = safe_path(key)
                if rel in seen_paths:
                    stem, dot, ext = rel.rpartition('.') if '.' in rel.rsplit('/', 1)[-1] else (rel, '', '')
                    n = 2
                    while f'{stem}~{n}{dot}{ext}' in seen_paths:
                        n += 1
                    renamed = f'{stem}~{n}{dot}{ext}'
                    print(f'warning: import key {key!r} maps to {rel}, already written; saved as {renamed}', file=sys.stderr)
                    rel = renamed
                seen_paths.add(rel)
                path = os.path.join(out, 'modules', rel)
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, 'wb') as f:
                    f.write(raw)
                modules.append((rel, len(raw), raw.count(b'\n') + 1))

    # elide (and optionally extract) every remaining data: URL outside the import maps
    shell = re.sub(r'(<script[^>]*type=["\']importmap["\'][^>]*>)(.*?)(</script>)',
                   lambda m: f'{m.group(1)}<!-- import map: {len(m.group(2))} chars, unpacked to modules/ -->{m.group(3)}',
                   html, flags=re.S | re.I)
    assets = collections.Counter()
    asset_bytes = collections.Counter()
    n = [0]

    def elide(m):
        mime, b64, payload = m.group(1), m.group(3), m.group(4)
        n[0] += 1
        assets[mime] += 1
        try:
            raw = decode(b64, payload)
        except Exception:
            raw = b''
        asset_bytes[mime] += len(raw)
        note = f'{len(payload)} chars'
        if extract and raw:
            name = f'asset-{n[0]:04d}.{EXT.get(mime, "bin")}'
            os.makedirs(os.path.join(out, 'assets'), exist_ok=True)
            with open(os.path.join(out, 'assets', name), 'wb') as f:
                f.write(raw)
            note += f' -> assets/{name}'
        return f'data:{mime},<ELIDED {note}>'

    shell = DATA_URL.sub(elide, shell)
    with open(os.path.join(out, 'shell.html'), 'w', encoding='utf-8') as f:
        f.write(shell)

    total = sum(s for _, s, _ in modules)
    print(f'page: {os.path.getsize(src):,} bytes')
    print(f'modules: {len(modules)} unpacked, {total:,} bytes, {sum(l for *_, l in modules):,} lines -> {out}/modules')
    by_dir = collections.Counter()
    for rel, size, _ in modules:
        by_dir['/'.join(rel.split('/')[:-1]) or '.'] += size
    for d, size in sorted(by_dir.items(), key=lambda x: -x[1])[:25]:
        print(f'  {size / 1024:8.0f} KB  {d}')
    if external:
        print(f'external imports ({len(external)}): ' + ', '.join(f'{k} -> {u}' for k, u in external[:10]))
    if assets:
        print('inline assets:' + ('' if extract else ' (pass --extract-assets to write them out)'))
        for mime, count in assets.most_common():
            print(f'  {count:5d} x {mime:<24} {asset_bytes[mime] / 1024:10.0f} KB')
    print(f'shell (page with data URLs elided): {out}/shell.html, {len(shell):,} chars')


if __name__ == '__main__':
    main()
