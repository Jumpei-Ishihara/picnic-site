// Exercise the published HTML from a Pages-like subdirectory in a disposable browser.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createExportServer } from '../export-bridge.cjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const source = process.argv.includes('--source') || process.argv.includes('--lab');
const baseline = process.argv.includes('--baseline');
const ios = process.env.IOS_SIMULATOR_UDID;
const dist = path.join(root, source ? '' : 'dist');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).dependencies.three;
const files = source ? [] : fs.readdirSync(dist, { recursive: true }).filter(f => fs.statSync(path.join(dist, f)).isFile());
if (!source) {
  const seen = new Set();
  let bytes = 0, duplicates = 0, wasted = 0;
  for (const f of files) {
    const data = fs.readFileSync(path.join(dist, f));
    if (!baseline && f.startsWith('assets/') && f.endsWith('.js') && data.length > 500_000)
      throw Error(`${f} exceeds 500 kB (${data.length} bytes)`);
    const hash = createHash('sha256').update(data).digest('hex');
    if (seen.has(hash)) { duplicates++; wasted += data.length; }
    seen.add(hash);
    bytes += data.length;
    if (!baseline && f.endsWith('.html') && /three@|<script type="importmap"/.test(data)) throw Error(f + ' contains CDN imports');
  }
  console.log({ bytes, duplicates, wasted });
  if (duplicates && !baseline) throw Error('Duplicate output');
  if (!baseline) {
    if (files.some(f => f.startsWith('dev/') || f.startsWith('legacy/exports/'))) throw Error('development assets published');
    for (const page of ['index.html','real/index.html']) {
      const html = fs.readFileSync(path.join(dist,page),'utf8');
      for (const [,url] of html.matchAll(/href=["']([^"'?#]+\.html)/g)) {
        if (!files.includes(path.join(path.dirname(page),url))) throw Error(page + ' missing ' + url);
      }
    }
  }
}
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'picnic-browser-'));
const out = process.env.REPORT_DIR;
if (out) fs.mkdirSync(out, { recursive: true });
const key = randomUUID();
const mime = { '.js':'text/javascript', '.mjs':'text/javascript', '.json':'application/json', '.html':'text/html', '.css':'text/css', '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml' };
const missing = new Set();
let chrome, timeout, bridge;
const media = path.join(out || profile, 'media-' + key);
function checkMedia() {
  const files = fs.readdirSync(media);
  if (files.length !== 3) throw Error('expected one PNG and two videos');
  for (const file of files) {
    const data = JSON.parse(execFileSync('ffprobe', ['-v','error','-select_streams','v:0','-show_streams','-of','json',path.join(media,file)]));
    const {width,height,nb_frames,duration} = data.streams[0];
    console.log({file,width,height,nb_frames,duration});
    if (width !== 1280 || height !== 720 || (file.startsWith('fixed') && (+nb_frames !== 180 || +duration !== 6))
      || (file.startsWith('native') && !(+nb_frames > 1))) throw Error('invalid export');
  }
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (process.env.TRACE) console.log(url.pathname);
  const send = (body, type = 'text/plain', status = 200) => {
    res.writeHead(status, { 'Content-Type': type + (type.startsWith('text/') ? '; charset=utf-8' : '') });
    res.end(body);
  };
  if (url.pathname === '/' + key) {
    if (req.method === 'GET') {
      if (ios) console.log(req.headers['user-agent']);
      return send('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><script type="module" src="/check.mjs"></script><body style="margin:0">', 'text/html');
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const name = url.searchParams.get('file');
    if (name && /^[\w.-]+\.(png|mp4|webm|frames)$/.test(name)) {
      if (out) fs.writeFileSync(path.join(out, name), Buffer.concat(chunks));
    } else {
      const line = Buffer.concat(chunks).toString();
      console.log(line);
      if (url.searchParams.has('done')) {
        if (missing.size) console.error('Missing assets', [...missing]);
        process.exitCode = line === 'PASS' && !missing.size ? 0 : 1;
        if (bridge && process.argv.includes('--export') && !process.exitCode) {
          try { checkMedia(); } catch (e) { console.error(e); process.exitCode = 1; }
        }
        stop();
      }
    }
    return send('ok');
  }
  if (url.pathname === '/check.mjs') return send(fs.readFileSync(new URL('check.mjs', import.meta.url)), 'text/javascript');
  if (url.pathname === '/favicon.ico') return send('', 'text/plain', 204);
  const rel = url.pathname.replace(/^\/picnic-site\//, '');
  const ext = path.extname(rel);
  const allowed = source ? /^(engine|previews|realsite|scenes|real|dev|node_modules\/three)\/|^[\w-]+\.(html|css|js)$/.test(rel) : files.includes(rel);
  if (!allowed || !fs.statSync(path.join(dist, rel), { throwIfNoEntry:false })?.isFile()) {
    missing.add(rel);
    return send('missing', 'text/plain', 404);
  }
  let data = fs.readFileSync(path.join(dist, rel));
  if (ext === '.html') {
    let html = data.toString();
    // Use exactly the npm distribution for offline source-mode checks.
    if (source && /cdn\.jsdelivr\.net\/npm\/three@/.test(html) && !html.includes('three@' + version + '/')) {
      missing.add(rel + ' importmap');
    }
    if (source) html = html.replaceAll('https://cdn.jsdelivr.net/npm/three@' + version + '/', '/picnic-site/node_modules/three/');
    if (baseline) html = html.replace(/<link [^>]*href="https[^>]*>/g, '');
    if (req.headers['sec-fetch-dest'] === 'iframe' || ios) {
      data = html.replace('<head>', '<head><script>parent.instrument(window)</script>');
    }
  }
  send(data, mime[ext] || 'application/octet-stream');
});
function stop() {
  clearTimeout(timeout);
  bridge?.close();
  server.close();
  server.closeAllConnections();
  chrome?.kill();
  if (ios) fs.rmSync(profile, {recursive:true, force:true});
}
server.listen(0, '127.0.0.1', async () => {
  const options = new URLSearchParams({ revision: version.split('.')[1], pages: process.env.PAGES || '' });
  for (const arg of process.argv.slice(2)) options.set(arg.slice(2), '1');
  if (out) options.set('save', '1');
  if (options.has('export') || options.has('live')) {
    fs.mkdirSync(media);
    bridge = await createExportServer({directory:media, origins:['http://127.0.0.1:' + server.address().port]});
    bridge.listen(0, '127.0.0.1');
    await once(bridge,'listening');
    options.set('bridge', 'http://127.0.0.1:' + bridge.address().port);
  }
  const url = 'http://127.0.0.1:' + server.address().port + '/' + key + '?' + options;
  process.exitCode = 1;
  timeout = setTimeout(() => { console.error('Browser timeout'); stop(); }, 300000);
  if (ios) {
    // Use a booted, dedicated simulator. Safari reaches this machine via loopback.
    execFileSync('xcrun', ['simctl', 'openurl', ios, url]);
    return;
  }
  const platform = process.platform === 'darwin';
  const bin = process.env.CHROME_PATH || (platform ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
  chrome = spawn(bin, ['--headless=new', '--no-first-run', '--disable-background-networking', '--disable-background-timer-throttling',
    '--user-data-dir=' + profile, ...(platform ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    url], { stdio: process.env.TRACE ? "inherit" : "ignore" });
  chrome.on('error', console.error);
  chrome.on('close', () => {
    if (server.listening) { console.error('Chrome exited early'); stop(); }
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  });
});
