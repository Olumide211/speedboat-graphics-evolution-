#!/usr/bin/env node
// ===== SECTION: final render =====
// Renders the film in segments (default 6 x 120 frames) with audio disabled, then
// concatenates them without re-encoding and verifies the result with ffprobe.
//   node scripts/render_final.mjs                 render every segment, concat, verify
//   node scripts/render_final.mjs --segments 3,4  re-render only these segments, then concat
//   node scripts/render_final.mjs --concat-only   just concat and verify
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { openBrowser, renderMedia, selectComposition } from '@remotion/renderer';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
};
const flag = (name) => args.includes('--' + name);

const FPS = 30;
const TOTAL = 720;
const SEG = 120;
const OUT = path.resolve('out/speedboat_graphics_evolution_16x9.mp4');
const SEG_DIR = path.resolve('out/segments');
const crf = Number(opt('crf', '17'));
const concurrency = Number(opt('concurrency', '1'));
const chromiumOptions = { gl: process.env.SBE_GL || 'swangle', browserExecutable: process.env.SBE_BROWSER || '/usr/local/bin/google-chrome' };
const segCount = TOTAL / SEG;
const all = Array.from({ length: segCount }, (_, i) => i);
const wanted = opt('segments', null) ? opt('segments').split(',').map(Number) : all;

fs.mkdirSync(SEG_DIR, { recursive: true });

// source fingerprint: segments rendered from different code are re-rendered
const hash = crypto.createHash('sha256');
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name)) hash.update(e.name).update(fs.readFileSync(p));
  }
};
walk(path.resolve('src'));
const srcHash = hash.digest('hex').slice(0, 16);

const segPath = (i) => path.join(SEG_DIR, 'seg_' + String(i).padStart(2, '0') + '.mp4');
const stampPath = (i) => path.join(SEG_DIR, 'seg_' + String(i).padStart(2, '0') + '.txt');

let exitCode = 0;
if (!flag('concat-only')) {
  const t0 = Date.now();
  const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts'), publicDir: path.resolve('public'), onProgress: () => {} });
  console.log('bundled in', ((Date.now() - t0) / 1000).toFixed(1), 's  source', srcHash);
  const browser = await openBrowser('chrome', { chromiumOptions });
  const composition = await selectComposition({ serveUrl, id: 'SpeedboatEvolution', inputProps: {}, puppeteerInstance: browser, chromiumOptions });
  for (const i of wanted) {
    const a = i * SEG;
    const b = a + SEG - 1;
    const stamp = fs.existsSync(stampPath(i)) ? fs.readFileSync(stampPath(i), 'utf8').trim() : '';
    if (fs.existsSync(segPath(i)) && stamp === srcHash && !flag('force')) {
      console.log('segment', i, 'is up to date, skipping');
      continue;
    }
    const t1 = Date.now();
    let last = 0;
    await renderMedia({
      composition,
      serveUrl,
      codec: 'h264',
      outputLocation: segPath(i),
      inputProps: {},
      puppeteerInstance: browser,
      chromiumOptions,
      frameRange: [a, b],
      muted: true, // silent: no audio track is written at all
      enforceAudioTrack: false,
      crf,
      pixelFormat: 'yuv420p',
      x264Preset: 'slow',
      imageFormat: 'png',
      concurrency,
      timeoutInMilliseconds: 3600000,
      onBrowserLog: (log) => {
        const text = String(log.text ?? '');
        if (/WebGL: INVALID|THREE\.WebGLProgram: Shader Error|GL_INVALID|Uncaught/.test(text)) console.log('[browser-error]', text.slice(0, 400));
      },
      onProgress: ({ renderedFrames, encodedFrames }) => {
        if (renderedFrames - last >= 10) {
          last = renderedFrames;
          const el = (Date.now() - t1) / 1000;
          console.log('  segment ' + i + ': rendered ' + renderedFrames + '/' + SEG + ' encoded ' + encodedFrames + '  ' + el.toFixed(0) + 's  ' + (el / Math.max(1, renderedFrames)).toFixed(2) + ' s/frame');
        }
      },
    });
    fs.writeFileSync(stampPath(i), srcHash + '\n');
    console.log('segment', i, 'frames', a + '-' + b, 'done in', ((Date.now() - t1) / 1000).toFixed(1), 's');
  }
  await browser.close({ silent: false });
}

if (flag('no-concat')) {
  console.log('worker finished; concat/verify skipped');
  process.exit(0);
}

// ---- concat (stream copy, no re-encode) ----
for (const i of all) if (!fs.existsSync(segPath(i))) throw new Error('missing segment ' + i);
const list = path.join(SEG_DIR, 'concat.txt');
fs.writeFileSync(list, all.map((i) => "file '" + segPath(i).replace(/'/g, "'\\''") + "'").join('\n') + '\n');
const cc = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', OUT], { stdio: 'inherit' });
if (cc.status !== 0) {
  console.error('concat failed');
  process.exit(1);
}

// ---- verify ----
const probe = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=index,codec_type,codec_name,width,height,pix_fmt,r_frame_rate,nb_frames,nb_read_frames,duration:format=duration,size,format_name', '-of', 'json', OUT], { encoding: 'utf8' });
const info = JSON.parse(probe.stdout);
const decode = spawnSync('ffmpeg', ['-v', 'error', '-i', OUT, '-f', 'null', '-'], { encoding: 'utf8' });
const v = info.streams.filter((s) => s.codec_type === 'video');
const a = info.streams.filter((s) => s.codec_type === 'audio');
const ok =
  v.length === 1 &&
  a.length === 0 &&
  v[0].width === 1920 &&
  v[0].height === 1080 &&
  v[0].r_frame_rate === '30/1' &&
  Number(v[0].nb_read_frames) === TOTAL &&
  Math.abs(Number(info.format.duration) - TOTAL / FPS) < 0.01 &&
  decode.status === 0 &&
  decode.stderr.trim() === '';
console.log(JSON.stringify({ output: path.relative(process.cwd(), OUT), streams: info.streams, format: info.format, decode_exit: decode.status, decode_stderr: decode.stderr.trim().slice(0, 300), verified: ok }, null, 1));
fs.writeFileSync(path.resolve('out/ffprobe_final.json'), JSON.stringify({ output: path.relative(process.cwd(), OUT), streams: info.streams, format: info.format, decode_exit: decode.status, decode_stderr: decode.stderr.trim(), verified: ok }, null, 1));
if (!ok) exitCode = 1;
process.exit(exitCode);
