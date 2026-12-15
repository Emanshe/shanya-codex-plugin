#!/usr/bin/env node
// Local Shanya desktop adapter. No network, shell, package installation or in-place edits.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

const formats = new Map([['.png', 'png'], ['.jpg', 'jpeg'], ['.jpeg', 'jpeg'],
  ['.webp', 'webp'], ['.pdf', 'pdf']]);
const targets = { balanced: { png: 70, webp: 90, jpeg: 40 }, lossless: {}, extreme: { png: 90, webp: 97 } };
const runFolder = /^Shanya-[a-zA-Z0-9]{6}$/;
const usage = 'Use --check, or --output DIR [--quality balanced|lossless|extreme] [--max-bytes N] [--app EXE] -- FILE_OR_DIRECTORY ...';

function options(args) {
  const opt = { quality: 'balanced', inputs: [] };
  while (args.length) {
    const key = args.shift();
    if (key === '--') { opt.inputs = args; break; }
    if (key === '--check') { opt.check = true; continue; }
    if (!['--output', '--app', '--quality', '--max-bytes'].includes(key) || !args[0] || args[0].startsWith('--'))
      throw Error(usage);
    opt[key.slice(2)] = args.shift();
  }
  if (!Object.hasOwn(targets, opt.quality)) throw Error(usage);
  if (opt['max-bytes'] !== undefined) {
    opt.limit = Number(opt['max-bytes']);
    if (!Number.isSafeInteger(opt.limit) || opt.limit < 1) throw Error(usage);
  }
  if (opt.check ? (opt.inputs.length || opt.output) : (!opt.output || !opt.inputs.length || opt.inputs.includes('')))
    throw Error(usage);
  return opt;
}

function application(explicit) {
  const win = process.platform === 'win32';
  if (!win && process.platform !== 'darwin') throw Error('Shanya requires a local macOS or Windows desktop.');
  const name = win ? '闪压-图片压缩.exe' : 'CardCompressor';
  const defaults = win ? [path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'Programs', 'Shanya', name)] : ['/Applications', path.join(os.homedir(), 'Applications')]
      .map(dir => path.join(dir, '闪压-图片压缩.app', 'Contents', 'MacOS', name));
  for (const file of explicit ? [explicit] : defaults) {
    if (!path.isAbsolute(file) || path.basename(file) !== name || (win && file.startsWith('\\\\'))) continue;
    try {
      if (!fs.lstatSync(file).isFile()) continue;
      fs.accessSync(file, fs.constants.X_OK);
      return fs.realpathSync.native(file);
    } catch { /* Try the next standard installation. */ }
  }
  throw Error('Shanya desktop 1.3.70+ was not found. Use --app with the trusted absolute path to ' + name + '.');
}

// Read container headers only. Do not flatten animated images to their first frame.
function inspect(file, format) {
  const fd = fs.openSync(file, 'r');
  try {
    const read = (pos, length) => {
      const buf = Buffer.alloc(length);
      if (fs.readSync(fd, buf, 0, length, pos) !== length) throw Error('Incomplete file header');
      return buf;
    };
    const head = read(0, 12);
    if (format === 'jpeg' && head.toString('hex', 0, 3) === 'ffd8ff') return 'still';
    if (format === 'pdf' && head.toString('ascii', 0, 5) === '%PDF-') return 'document';
    if (format === 'webp' && head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8) === 'WEBP') {
      const chunk = read(12, 9);
      return chunk.toString('ascii', 0, 4) === 'VP8X' && (chunk[8] & 2) ? 'animated' : 'still';
    }
    if (format === 'png' && head.toString('hex', 0, 8) === '89504e470d0a1a0a') {
      const size = fs.fstatSync(fd).size;
      for (let pos = 8; pos < size;) {
        const chunk = read(pos, 8);
        const tag = chunk.toString('ascii', 4);
        if (tag === 'acTL') return 'animated';
        if (tag === 'IDAT') return 'still';
        pos += 12 + chunk.readUInt32BE(0);
      }
    }
    throw Error('File header does not match the requested format');
  } finally { fs.closeSync(fd); }
}

function collect(inputs, results) {
  const files = [], seen = new Set();
  function visit(input, relative = '') {
    try {
      const stat = fs.lstatSync(input);
      if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile())) {
        results.push({input, status: 'skipped', reason: 'Link or special file'}); return;
      }
      const key = fs.realpathSync.native(input);
      if (seen.has(key)) return;
      seen.add(key);
      if (stat.isDirectory()) {
        for (const name of fs.readdirSync(input).sort()) {
          if (name.startsWith('.') || runFolder.test(name)) continue;
          visit(path.join(input, name), path.join(relative, name));
        }
        return;
      }
      const format = formats.get(path.extname(input).toLowerCase());
      if (!format || inspect(input, format) === 'animated') {
        results.push({input, status: 'unsupported', reason: format ? 'Animated image' : 'Unsupported extension'}); return;
      }
      files.push({input, relative: relative || path.basename(input), format, before: stat.size});
    } catch (error) { results.push({input, status: 'error', reason: error.message}); }
  }
  for (const input of inputs) visit(path.resolve(input));
  return files;
}

function exportsIn(dir) {
  return fs.readdirSync(dir, {withFileTypes:true}).flatMap(entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return exportsIn(file);
    return entry.isFile() && formats.has(path.extname(file).toLowerCase()) ? [file] : [];
  });
}

function publish(source, destination) {
  const {dir, name, ext} = path.parse(destination);
  fs.mkdirSync(dir, {recursive:true});
  for (let i = 1; ; i++) {
    const file = i === 1 ? destination : path.join(dir, name + '-' + i + ext);
    try {
      fs.copyFileSync(source, file, fs.constants.COPYFILE_EXCL);
      return file;
    } catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
}

function compress(job, app, opt, root) {
  const {input, relative, format, before} = job;
  const stage = fs.mkdtempSync(path.join(root, '.stage-'));
  try {
    const run = spawnSync(app, ['--compress', format, '--quality', opt.quality, stage, input],
      {cwd:path.dirname(app), windowsHide:true, timeout:600000, encoding:'utf8', stdio:['ignore', 'ignore', 'pipe']});
    if (run.error) throw run.error;
    if (run.status !== 0)
      throw Error('Shanya exited with ' + (run.signal || run.status) + ' ' + run.stderr.trim().slice(0, 350));
    const exports = exportsIn(stage);
    // macOS preserves a PDF without writing a copy if optimization cannot reduce its size.
    if (exports.length !== 1 && !(process.platform === 'darwin' && format === 'pdf' && !exports.length))
      throw Error('Expected one same-format file from Shanya');
    const [file] = exports;
    if (file && (formats.get(path.extname(file).toLowerCase()) !== format || inspect(file, format) === 'animated'))
      throw Error('Unexpected output format');
    const after = file ? Math.min(before, fs.statSync(file).size) : before;
    const output = after < before ? publish(file, path.join(root, relative)) : null;
    const target = targets[opt.quality][format];
    return {input, format, status:output ? 'compressed' : 'unchanged', output, before, after,
      savedPercent:percent(before, after), targetPercent:target ?? null,
      missedTarget:target ? (before - after) * 100 < before * target : null,
      overLimit:opt.limit ? after > opt.limit : null};
  } finally { fs.rmSync(stage, {recursive:true, force:true}); }
}

function percent(before, after) { return before ? Number((100 * (before - after) / before).toFixed(2)) : 0; }

function main(opt) {
  const app = application(opt.app);
  if (opt.check) return {app, platform:process.platform, node:process.version};
  const results = [];
  const jobs = collect(opt.inputs, results);
  let root = null;
  if (jobs.length) {
    const dir = path.resolve(opt.output);
    fs.mkdirSync(dir, {recursive:true});
    root = fs.mkdtempSync(path.join(dir, 'Shanya-'));
    for (const job of jobs) {
      try { results.push(compress(job, app, opt, root)); }
      catch (error) { results.push({input:job.input, status:'error', reason:error.message}); }
    }
    if (!fs.readdirSync(root).length) { fs.rmdirSync(root); root = null; }
  }
  const summary = {compressed:0, unchanged:0, unsupported:0, skipped:0, error:0, missedTarget:0,
    overLimit:0, before:0, after:0};
  for (const result of results) {
    summary[result.status]++;
    if (result.missedTarget) summary.missedTarget++;
    if (result.overLimit) summary.overLimit++;
    summary.before += result.before || 0;
    summary.after += result.after || 0;
  }
  summary.savedPercent = percent(summary.before, summary.after);
  if (summary.error || !jobs.length) process.exitCode = 1;
  return {quality:opt.quality, maxBytes:opt.limit ?? null, outputDirectory:root, summary, results};
}

// Keep stdout as a single JSON document, including when a Windows host captures it via a pipe.
let report;
try { report = main(options(process.argv.slice(2))); }
catch (error) { report = {error:error.message}; process.exitCode = 2; }
fs.writeFileSync(1, JSON.stringify(report) + '\n');
