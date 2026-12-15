// The plugin contains a complete offline runtime. Only signed image workers can be updated.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, verify } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const runtime = fileURLToPath(new URL('../../../runtime/', import.meta.url));
const win = process.platform === 'win32';
const platform = win ? 'windows-x64' : 'macos-universal';
const publicKeys = {
  'macos-universal': '026c34a0bbc2d109fcdb482ae44a85f979a0120588883b4a33630b8d482f9966eb54955751e794fa83ff23772a3087cec8304e2b957dc8a461d78e83ecf24f52',
  'windows-x64': '8df1e0dc94c341c7da6b096ca7c21a3292b30effc46a539ef18cb7f27a421d75299ba2b503c1fc79c3780b7e16c2edcabd328a543ee733ba50301b07cd6f2145'
};
const maxBytes = 24 * 1024 * 1024;
const origin = 'https://hunter-codex.com/shanya-updates/';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function read(file, max = maxBytes) {
  const info = fs.lstatSync(file);
  if (!info.isFile() || info.size > max) throw Error('Invalid runtime file: ' + path.basename(file));
  return fs.readFileSync(file);
}

// SHYENG01 protocol 2: P-256 signed header, 39-byte policy, 12-byte build stamp, native worker.
export function unpack(bytes, target) {
  const id = target === 'windows-x64' ? 2 : 1;
  if (!Object.hasOwn(publicKeys, target) || bytes.length < 687 || bytes.length > maxBytes ||
      bytes.toString('utf8', 0, 8) !== 'SHYENG01' || !bytes.readUInt32BE(8) ||
      bytes.readUInt32BE(12) !== 2 || bytes.readUInt32BE(16) !== id || bytes.readUInt32BE(20) !== id ||
      bytes.readUInt32BE(24) !== bytes.length - 124 || sha(bytes.subarray(124)) !== bytes.toString('hex',28,60) ||
      !/^\d{12}$/.test(bytes.toString('utf8',163,175))) throw Error('Invalid image engine package');
  const key = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d03010703420004' + publicKeys[target], 'hex');
  if (!verify('sha256', bytes.subarray(0,60), {key, type:'spki', format:'der', dsaEncoding:'ieee-p1363'},
              bytes.subarray(60,124))) throw Error('Invalid image engine signature');
  return {revision:bytes.readUInt32BE(8), policy:bytes.toString('hex',124,163), code:bytes.subarray(175)};
}

async function download(relative, limit, timeout) {
  const response = await fetch(origin + relative, {signal:AbortSignal.timeout(timeout), redirect:'error'});
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit)
    throw Error('Update server unavailable');
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > limit) throw Error('Update too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

function save(file, bytes) {
  fs.mkdirSync(path.dirname(file), {recursive:true, mode:0o700});
  const stage = fs.mkdtempSync(path.join(path.dirname(file), '.save-'));
  try {
    const temp = path.join(stage, 'data');
    fs.writeFileSync(temp, bytes, {flag:'wx', mode:0o600});
    fs.renameSync(temp, file);
  } finally { fs.rmSync(stage, {recursive:true, force:true}); }
}

function testWorker(engine, dir) {
  const file = path.join(dir, 'engine-' + engine.revision + (win ? '.exe' : ''));
  fs.writeFileSync(file, engine.code, {flag:'wx', mode:0o700});
  const test = spawnSync(file, ['--self-test'], {cwd:dir, windowsHide:true, timeout:30000, stdio:'ignore'});
  if (test.error || test.status !== 0) throw Error('Image engine self-test failed: ' + (test.error?.code || test.signal || test.status));
  return {worker:file, revision:engine.revision, policy:engine.policy};
}

async function imageWorker(dir, opt) {
  const cache = win ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(),'AppData','Local'), 'ShanyaCodex')
    : path.join(os.homedir(),'Library','Caches','ShanyaCodex');
  const stored = path.join(cache, platform + '.bin');
  const checked = path.join(cache, platform + '.checked');
  const bundled = unpack(read(path.join(runtime, platform + '.bin')), platform);
  let active, lastCheck = 0;
  try {
    const saved = unpack(read(stored), platform);
    if (saved.revision > bundled.revision) active = testWorker(saved, dir);
  } catch { /* Missing, corrupt or incompatible cache. The signed bundled worker is always available. */ }
  active ??= testWorker(bundled, dir);
  if (opt.offline) return {...active, update:'offline'};
  try { lastCheck = Number(read(checked, 32)); } catch { /* first use */ }
  const age = Date.now() - lastCheck;
  if (!opt.update && age >= 0 && age < 86400000) return {...active, update:'cached'};
  try {
    const index = (await download('stable.txt', 512, 3000)).toString('utf8');
    const revision = Number(/^engine=([1-9]\d{0,9})$/m.exec(index)?.[1]);
    const tag = /^engine_tag=(engine-V\d+\.\d+\.\d+\.\d{8}\.\d{4})$/m.exec(index)?.[1];
    if (!revision || !tag) throw Error('Invalid update index');
    let update = 'current';
    if (revision > active.revision) {
      const bytes = await download(tag + '/shanya-engine-' + platform + '-' + revision + '.bin', maxBytes, 30000);
      const next = unpack(bytes, platform);
      if (next.revision !== revision) throw Error('Unexpected engine revision');
      const verified = testWorker(next, dir);
      save(stored, bytes);
      active = verified;
      update = 'updated';
    }
    save(checked, String(Date.now()));
    return {...active, update};
  } catch {
    // Throttle failed checks for one hour. A read-only cache must not prevent compression.
    try { save(checked, String(Date.now() - 23 * 3600000)); } catch {}
    return {...active, update:'unavailable'};
  }
}

export async function prepare(dir, opt, needImages, needPDF) {
  const darwin = Number(os.release().split('.')[0]);
  if (!(win && process.arch === 'x64') &&
      !(process.platform === 'darwin' && darwin >= 22 && ['arm64','x64'].includes(process.arch)))
    throw Error('Shanya supports macOS 13+ (Intel or Apple silicon) or Windows x64 with x64 Node.js.');
  const result = {mode:'standalone', platform, node:process.version};
  if (needPDF) {
    const files = win ? ['ShanyaPDFOptimize.exe'] : darwin < 24 ? ['ShanyaPDFKit'] :
      ['ShanyaPDFOptimize','libqpdf.30.dylib'];
    const hashes = JSON.parse(read(path.join(runtime, 'integrity.json'), 4096));
    for (const name of files) {
      const bytes = read(path.join(runtime, name));
      if (sha(bytes) !== hashes[name]) throw Error('PDF runtime integrity check failed: ' + name);
      fs.writeFileSync(path.join(dir, name), bytes, {flag:'wx', mode:0o700});
    }
    result.pdf = files[0];
  }
  if (needImages) Object.assign(result, await imageWorker(dir, opt));
  return result;
}

export function runJob(engine, dir, job, stage, quality) {
  const pdf = job.format === 'pdf';
  let args;
  if (pdf) {
    const presets = {lossless:['300','65'], balanced:['144','75'], extreme:['72','50']};
    args = [...presets[quality], job.input, path.join(stage, 'result.pdf')];
  } else {
    const level = win ? {lossless:'0', balanced:'1', extreme:'2'}[quality] : quality;
    const format = (win ? {png:'0',webp:'1',jpeg:'2'} : {png:'png',webp:'webp',jpeg:'jpg'})[job.format];
    args = ['--job', job.input, stage, level, '1', engine.policy, format];
  }
  const run = spawnSync(pdf ? path.join(dir, engine.pdf) : engine.worker, args,
    {cwd:dir, windowsHide:true, timeout:600000, encoding:'utf8', stdio:['ignore','ignore','pipe']});
  if (run.error) throw run.error;
  if (pdf && run.status === 4) throw Error('Encrypted, signed or form PDF is unsupported');
  if (pdf && run.status === 6) throw Error('PDF exceeds the 500-page limit');
  if (run.status !== 0) throw Error('Shanya exited with ' + (run.signal || run.status));
  if (!pdf) {
    const report = read(path.join(stage, win ? 'report.bin' : 'report.json'), 65536);
    if (win) {
      if (report.length !== 1 || report[0] !== 0) throw Error('Image processing failed: ' + report[0]);
    } else {
      const rows = JSON.parse(report);
      if (rows.length !== 1 || !rows[0] || rows[0].error) throw Error(rows[0]?.error || 'Invalid engine report');
    }
  }
}
