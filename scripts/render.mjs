#!/usr/bin/env node
// ===== SECTION: Remotion render helper =====
// Usage:
//   node scripts/render.mjs still <composition> <out.png> [--frames 0,30,495] [--scale 0.5] [--props '{...}'] [--gl angle]
//   node scripts/render.mjs video <composition> <out.mp4> [--range a-b] [--scale 1] [--props '{...}'] [--crf 17] [--concurrency 1]
import path from 'node:path';
import fs from 'node:fs';
import { bundle } from '@remotion/bundler';
import { openBrowser, renderMedia, renderStill, selectComposition } from '@remotion/renderer';

const args = process.argv.slice(2);
const mode = args[0];
const compId = args[1];
const outPath = path.resolve(args[2]);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
};
const gl = opt('gl', process.env.SBE_GL || 'swangle');
const scale = Number(opt('scale', '1'));
const inputProps = JSON.parse(opt('props', '{}'));
const crf = Number(opt('crf', '17'));
const concurrency = Number(opt('concurrency', '1'));
const browserExecutable = process.env.SBE_BROWSER || '/usr/local/bin/google-chrome';
const chromiumOptions = { gl, browserExecutable };
const timeoutInMilliseconds = Number(opt('timeout', '900000'));

const t0 = Date.now();
const serveUrl = await bundle({
  entryPoint: path.resolve('src/index.ts'),
  publicDir: path.resolve('public'),
  onProgress: () => {},
});
console.log('bundled in', ((Date.now() - t0) / 1000).toFixed(1), 's');
fs.mkdirSync(path.dirname(outPath), { recursive: true });

const logs = [];
const onBrowserLog = (log) => {
  const text = String(log.text ?? '');
  const bad = /WebGL: INVALID|THREE\.WebGLProgram: Shader Error|GL_INVALID|Uncaught|TypeError|ReferenceError|Error:/.test(text);
  logs.push({ bad, text: text.slice(0, 600), type: log.type });
  if (bad) console.log('[browser-error]', log.type, text.slice(0, 600));
  else if (text.startsWith('SBE')) console.log('[' + log.type + ']', text.slice(0, 900));
};

const browser = await openBrowser('chrome', { chromiumOptions });
const composition = await selectComposition({ serveUrl, id: compId, inputProps, puppeteerInstance: browser, chromiumOptions, onBrowserLog });
console.log('composition', composition.id, composition.width + 'x' + composition.height, composition.fps + 'fps', composition.durationInFrames + 'f');

let exitCode = 0;
try {
  if (mode === 'still') {
    const frames = String(opt('frames', '0')).split(',').map((s) => Number(s.trim()));
    for (const frame of frames) {
      const target = frames.length === 1 ? outPath : outPath.replace(/\.png$/, '_' + String(frame).padStart(4, '0') + '.png');
      const t1 = Date.now();
      await renderStill({ composition, serveUrl, output: target, frame, inputProps, puppeteerInstance: browser, chromiumOptions, onBrowserLog, scale, imageFormat: 'png', timeoutInMilliseconds });
      console.log('still', frame, '->', path.relative(process.cwd(), target), ((Date.now() - t1) / 1000).toFixed(1) + 's');
    }
  } else if (mode === 'video') {
    const range = opt('range', null);
    const frameRange = range ? range.split('-').map(Number) : null;
    const t1 = Date.now();
    await renderMedia({
      composition,
      serveUrl,
      codec: 'h264',
      outputLocation: outPath,
      inputProps,
      puppeteerInstance: browser,
      chromiumOptions,
      onBrowserLog,
      scale,
      muted: true, // silent: no audio track at all
      enforceAudioTrack: false,
      crf,
      pixelFormat: 'yuv420p',
      x264Preset: 'slow',
      imageFormat: 'jpeg',
      jpegQuality: 96,
      concurrency,
      timeoutInMilliseconds,
      frameRange,
      onProgress: ({ renderedFrames, encodedFrames }) => {
        if (renderedFrames % 10 === 0) process.stdout.write('\r  rendered ' + renderedFrames + ' encoded ' + encodedFrames + '   ');
      },
    });
    console.log('\nvideo ->', path.relative(process.cwd(), outPath), ((Date.now() - t1) / 1000).toFixed(1) + 's');
  } else {
    throw new Error('unknown mode ' + mode);
  }
} catch (err) {
  console.error('RENDER FAILED:', err && err.stack ? err.stack : err);
  exitCode = 1;
}
const bad = logs.filter((l) => l.bad);
console.log('browser logs:', logs.length, 'errors:', bad.length);
await browser.close({ silent: false });
process.exit(exitCode);
