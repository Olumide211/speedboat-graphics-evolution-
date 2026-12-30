#!/usr/bin/env python3
"""Visual QC helpers for the Speedboat Graphics Evolution film.

  python3 scripts/qc.py sheet  --video out/film.mp4 --frames 0,30,60 --out qc/sheet.png [--cols 4] [--width 480]
  python3 scripts/qc.py sheet  --stills qc/m4 --pattern 'era_*.png' --out qc/sheet.png
  python3 scripts/qc.py scan   --video out/film.mp4 --out qc/scan.json
  python3 scripts/qc.py compare a.png b.png
"""
import argparse
import glob
import json
import os
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw, ImageFont

FPS = 30


def run(cmd):
    return subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def font(size):
    for path in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def extract_frames(video, frames, width):
    """Decodes the requested frames (ascending) at the given width. Returns a list of RGB arrays."""
    frames = sorted(set(frames))
    sel = '+'.join('eq(n\\,%d)' % f for f in frames)
    with tempfile.TemporaryDirectory() as tmp:
        pattern = os.path.join(tmp, 'f_%04d.png')
        run(['ffmpeg', '-v', 'error', '-y', '-i', video, '-vf', "select='%s',scale=%d:-1:flags=area" % (sel, width), '-vsync', '0', pattern])
        out = []
        for i, f in enumerate(frames):
            path = os.path.join(tmp, 'f_%04d.png' % (i + 1))
            out.append((f, np.asarray(Image.open(path).convert('RGB'))))
        return out


def make_sheet(items, out, cols, labels=None):
    """items: list of (label, RGB array)."""
    h, w = items[0][1].shape[:2]
    rows = (len(items) + cols - 1) // cols
    pad, bar = 6, 26
    sheet = Image.new('RGB', (cols * (w + pad) + pad, rows * (h + bar + pad) + pad), (18, 18, 22))
    draw = ImageDraw.Draw(sheet)
    fnt = font(16)
    for i, (label, arr) in enumerate(items):
        x = pad + (i % cols) * (w + pad)
        y = pad + (i // cols) * (h + bar + pad)
        sheet.paste(Image.fromarray(arr), (x, y + bar))
        draw.text((x + 4, y + 3), label, fill=(235, 235, 240), font=fnt)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    sheet.save(out)
    return out


def cmd_sheet(a):
    if a.video:
        frames = [int(x) for x in a.frames.split(',')]
        items = [('f%d  %.2fs' % (f, f / FPS), arr) for f, arr in extract_frames(a.video, frames, a.width)]
    else:
        paths = sorted(glob.glob(os.path.join(a.stills, a.pattern)))
        items = []
        for p in paths:
            im = Image.open(p).convert('RGB')
            im = im.resize((a.width, round(im.height * a.width / im.width)), Image.LANCZOS)
            items.append((os.path.splitext(os.path.basename(p))[0], np.asarray(im)))
    if not items:
        sys.exit('no frames found')
    print(make_sheet(items, a.out, a.cols), len(items), 'tiles')


def cmd_scan(a):
    w, h = 320, 180
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', a.video, '-vf', 'scale=%d:%d:flags=area,format=gray' % (w, h), '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)
    means, stds, diffs = [], [], []
    prev = None
    first = None
    last = None
    while True:
        buf = p.stdout.read(w * h)
        if len(buf) < w * h:
            break
        fr = np.frombuffer(buf, dtype=np.uint8).astype(np.float32)
        means.append(float(fr.mean()))
        stds.append(float(fr.std()))
        if prev is not None:
            diffs.append(float(np.abs(fr - prev).mean()))
        if first is None:
            first = fr.copy()
        prev = fr
        last = fr
    p.wait()
    n = len(means)
    diffs = np.array(diffs)
    med = np.median(diffs)
    spikes = []
    for i, d in enumerate(diffs):
        lo, hi = max(0, i - 6), min(len(diffs), i + 7)
        local = np.median(np.concatenate([diffs[lo:i], diffs[i + 1:hi]])) if hi - lo > 2 else med
        if d > 12 and d > 3.5 * max(local, 0.5):
            spikes.append({'frame': i + 1, 'diff': round(float(d), 2), 'local_median': round(float(local), 2)})
    black = [i for i, m in enumerate(means) if m < 3.0]
    white = [i for i, m in enumerate(means) if m > 238.0]
    res = {
        'frames': n,
        'mean_min': round(min(means), 2), 'mean_max': round(max(means), 2), 'mean_avg': round(float(np.mean(means)), 2),
        'black_frames': black,
        'white_frames': white,
        'diff_median': round(float(med), 3),
        'spikes': spikes,
    }
    if n >= 720:
        seam = float(np.abs(last - first).mean())
        res['seam'] = {
            'diff_718_719': round(float(diffs[718]), 3),
            'diff_719_000': round(seam, 3),
            'ratio_to_median': round(seam / max(float(med), 1e-3), 2),
            'continuous': bool(seam < 3.0 * max(float(diffs[718]), 1.0)),
        }
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    with open(a.out, 'w') as f:
        json.dump(res, f, indent=1)
    print(json.dumps(res, indent=1))


def cmd_compare(a):
    x = np.asarray(Image.open(a.a).convert('RGB')).astype(np.int16)
    y = np.asarray(Image.open(a.b).convert('RGB')).astype(np.int16)
    if x.shape != y.shape:
        sys.exit('size mismatch %s vs %s' % (x.shape, y.shape))
    d = np.abs(x - y)
    print(json.dumps({
        'a': a.a, 'b': a.b,
        'mean_abs_diff': round(float(d.mean()), 4),
        'max_abs_diff': int(d.max()),
        'pixels_diff_gt_8_pct': round(float((d.max(axis=2) > 8).mean() * 100), 4),
        'identical': bool(d.max() == 0),
    }, indent=1))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest='cmd', required=True)
    s = sub.add_parser('sheet')
    s.add_argument('--video')
    s.add_argument('--frames', default='0')
    s.add_argument('--stills')
    s.add_argument('--pattern', default='*.png')
    s.add_argument('--out', required=True)
    s.add_argument('--cols', type=int, default=4)
    s.add_argument('--width', type=int, default=480)
    s.set_defaults(fn=cmd_sheet)
    s = sub.add_parser('scan')
    s.add_argument('--video', required=True)
    s.add_argument('--out', required=True)
    s.set_defaults(fn=cmd_scan)
    s = sub.add_parser('compare')
    s.add_argument('a')
    s.add_argument('b')
    s.set_defaults(fn=cmd_compare)
    a = ap.parse_args()
    a.fn(a)


if __name__ == '__main__':
    main()
