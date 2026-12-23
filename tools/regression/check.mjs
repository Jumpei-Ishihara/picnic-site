const params = new URLSearchParams(location.search);
const baseline = params.has('baseline');
const full = params.has('full');
const pages = { myoden:'__myoden', 'myoden-far':'__myodenfar', edogawa:'__edo', nagisa:'__nagisa' };
const send = (body, suffix = '') => fetch(location.pathname + '?' + suffix, { method:'POST', body });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function check(ok, reason) { if (!ok) throw Error(reason); }
window.instrument = w => {
  const stats = w.stats = { jobs:0, responses:0, failures:0, errors:[] };
  if (params.has('delay') && !params.has('interaction') && !baseline &&
      Object.hasOwn(pages, w.location.pathname.split('/').pop().replace('.html', ''))) {
    const observer = new w.MutationObserver(() => {
      const walk = w.document.getElementById('s-walk');
      if (!walk || !w.document.querySelector('#start[role=dialog]')) return;
      observer.disconnect();
      const ready = new w.MutationObserver(() => {
        if (w.document.getElementById('loading')) return;
        ready.disconnect();
        stats.readyMs = Math.round(w.performance.now());
        const resources = w.performance.getEntriesByType('resource');
        stats.initialKB = Math.ceil(resources.reduce((n, e) => n + e.decodedBodySize, 0) / 1000);
      });
      ready.observe(w.document.body, {childList:true, subtree:true});
      w.document.getElementById('s-sunset').click();
      walk.click();
      walk.click();
      stats.queued = !!w.document.getElementById('loading') &&
        walk.getAttribute('aria-pressed') === 'true' && !!w.document.querySelector('#start [role=status]')?.textContent;
    });
    observer.observe(w.document, { childList:true, subtree:true });
  }
  const original = w.fetch.bind(w);
  w.fetch = (url, options) => {
    if (typeof url === 'string' && url.startsWith('http://127.0.0.1:18923/')) {
      if (!params.has('bridge') || (stats.native && url.endsWith('/health'))) return Promise.reject(Error('no bridge'));
      url = url.replace('http://127.0.0.1:18923', params.get('bridge'));
    }
    const resource = new URL(url, w.location.href);
    const failedDetail = w.location.search.includes('failDetail') && resource.pathname.endsWith('grass_normal_1024.webp');
    if (params.has('delay') && failedDetail && options?.cache === 'reload') {
      stats.detailRetries = (stats.detailRetries ?? 0) + 1;
      return Promise.resolve(new w.Response('', { status:503 }));
    }
    if (params.has('delay') && /\/(scenes|assets\/ground)\//.test(resource.pathname) &&
        /\.(webp|json)$/.test(resource.pathname) && !params.has('source') && !baseline) {
      if (options?.cache !== 'force-cache' || !/^[0-9a-f]{16}$/.test(resource.searchParams.get('v')))
        stats.errors.push('Missing cache revision: ' + url);
    }
    if (params.has('delay') && /_1024\.webp/.test(url) && String(url).includes('/assets/ground/')) {
      if (w.document.getElementById('loading')) stats.premature = true;
      stats.detail = (stats.detail ?? 0) + 1;
      if (failedDetail)
        return Promise.resolve(new w.Response('', { status:503 }));
    }
    if (params.has('delay') && /scene\.json$/.test(resource.pathname)) stats.sceneRequests = (stats.sceneRequests ?? 0) + 1;
    if (params.has('delay') && /(?:^|\/)scenes\/[^/]+\/[^/]+\.webp$/.test(resource.pathname)) {
      const requests = stats.terrain ??= [];
      const request = { url, start:performance.now() };
      requests.push(request);
      return wait(100).then(() => original(url, options)).then(response => {
        request.end = performance.now();
        return response;
      });
    }
    return original(url, options);
  };
  w.Worker = class extends w.Worker {
    constructor(...args) {
      stats.jobs++;
      if (w.location.search.includes('failWorker')) { stats.failures++; throw Error('forced fallback'); }
      super(...args);
      this.addEventListener('message', () => stats.responses++);
      this.addEventListener('error', () => stats.failures++);
    }
  };
  w.console.error = (...args) => stats.errors.push(args.join(' ').slice(0, 500));
  w.addEventListener('error', e => { if (e.message) stats.errors.push(e.message); });
  w.addEventListener('unhandledrejection', e => stats.errors.push(String(e.reason)));
  if (!w.location.pathname.includes('/real/') && !params.has('lab') && !params.has('live')) w.requestAnimationFrame = () => 0;
};
async function exportsTest(a,s) {
  a.setView('lunch');
  a.setHour(12);
  a.setElapsed(1.25);
  a.life.traffic.enabled = true;
  const verify = () => check(!a.capture.busy && a.clock.elapsed === 1.25 && a.life.traffic.enabled &&
    a.pixel.fixedSize?.width === 320, 'capture state was not restored');
  const png = await a.capture.png('still');
  check(png.where === 'downloads','PNG bridge'); png.dispose(); verify();
  let cancelled = false;
  try {
    await a.capture.startVideo({duration:6, filename:'cancel', onProgress:() => a.capture.stopVideo()});
  } catch (e) { cancelled = /中止/.test(e.message); }
  check(cancelled, 'cancel'); verify();
  const video = await a.capture.startVideo({duration:6, filename:'fixed'});
  check(video.where === 'downloads','frames'); verify();
  s.native = true;
  const tick = setInterval(() => a.step(1/30), 33);
  try {
    const native = await a.capture.startVideo({duration:1, filename:'native'});
    check(native.where === 'downloads' && native.sourceMime.startsWith('video/'), 'MediaRecorder');
    native.dispose(); verify();
  } finally { clearInterval(tick); }
}
const originals = {};
async function measure(gl, draw) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const cpu = [], gpu = [];
  for (let i = 0; i < 12; i++) draw(i / 30);
  for (let batch = 0; batch < 6; batch++) {
    const queries = [];
    for (let i = 0; i < 10; i++) {
      if (ext) {
        const query = gl.createQuery();
        queries.push(query);
        gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      }
      const start = performance.now();
      draw((batch * 10 + i) / 30);
      cpu.push(performance.now() - start);
      if (ext) gl.endQuery(ext.TIME_ELAPSED_EXT);
    }
    gl.flush();
    if (ext) {
      for (let i=0; i<200 && !gl.getQueryParameter(queries.at(-1), gl.QUERY_RESULT_AVAILABLE); i++) await wait(10);
      const valid = !gl.getParameter(ext.GPU_DISJOINT_EXT);
      for (const query of queries) {
        if (valid && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(query);
      }
    } else await wait(20);
  }
  function stats(a) {
    a.sort((a,b) => a-b);
    return a.length ? [a.length, a[Math.ceil(a.length*.5)-1], a[Math.ceil(a.length*.95)-1]] : null;
  }
  return {cpu:stats(cpu), gpu:stats(gpu)};
}
async function interactions(frame, w, a, name) {
  const el = id => w.document.getElementById(id);
  function key(target, code, options = {}) {
    return target.dispatchEvent(new w.KeyboardEvent('keydown', {code, bubbles:true, cancelable:true, ...options}));
  }
  const pose = () => [a.player.x, a.player.z, a.player.yaw, a.controls.eye, a.sitting, a.base.isHome].join('/');
  const sizes = [[320,568],[390,844],[568,320],[844,390]];
  async function resize(width, height) {
    frame.width = width;
    frame.height = height;
    await wait(80);
    // iOSはiframeの寸法とresizeによるWebGLの再設定が別フレームで確定する。
    for (let i=0;i<50;i++) {
      const canvas = el('view');
      const size = a.pixel?.screenSize?.();
      if (w.innerWidth === width && w.innerHeight === height &&
          (!size || el('x-preview')?.contains(canvas) || (canvas.width === size.width && canvas.height === size.height))) return;
      await wait(40);
    }
    throw Error('resize timeout ' + [width,height,w.innerWidth,w.innerHeight]);
  }
  function panel(node, bottom) {
    const rect = node.getBoundingClientRect();
    const label = name + ' ' + node.id + ' ' + w.innerWidth + '×' + w.innerHeight;
    check(rect.height > 0 && rect.top >= 0 && rect.bottom <= bottom, label + ' bounds ' + rect.top);
    check(node.scrollWidth <= node.clientWidth, label + ' horizontal overflow');
    if (node.scrollHeight > node.clientHeight)
      check(['auto','scroll'].includes(w.getComputedStyle(node).overflowY), label + ' scrolling disabled');
    node.scrollTop = node.scrollHeight;
    check(node.scrollHeight - node.clientHeight - node.scrollTop <= 1, label + ' cannot scroll');
    node.scrollTop = 0;
  }
  for (const size of sizes) {
    await resize(...size);
    const card = el('start').querySelector('.card');
    panel(card, w.innerHeight);
    if (el('s-lunch') && !baseline) {
      const box = card.getBoundingClientRect();
      check(el('bar').inert && !el('start').inert, name + ' start focus');
      const first = el('s-lunch'), last = card.querySelector('.places-link');
      first.focus();
      key(first, 'Tab', {key:'Tab',shiftKey:true});
      check(w.document.activeElement === last, name + ' reverse Tab');
      key(last, 'Tab', {key:'Tab'});
      check(w.document.activeElement === first, name + ' forward Tab');
      for (const id of ['s-lunch', 's-sunset', 's-walk']) {
        const b = el(id).getBoundingClientRect();
        check(b.height >= 40 && b.top >= box.top && b.bottom <= box.bottom && b.left >= box.left && b.right <= box.right,
          name + ' start action clipped ' + id + ' ' + size);
      }
    }
  }
  if (name === 'town_3d') return;
  el(name === 'picnic' ? 's-sit' : 's-lunch').click();
  if (name !== 'picnic' && !baseline) {
    check(!el('bar').inert && !el('start') && w.document.activeElement === el('view'), name + ' dock disabled');
    w.document.body.classList.add('ui-idle');
    el('o-more').focus();
    check(!w.document.body.classList.contains('ui-idle') && w.getComputedStyle(el('bar')).opacity === '1', name + ' invisible focus');
    el('o-more').blur();
  }
  if (name === 'myoden') {
    const matches = (bearing, pitch) => Math.abs(a.player.yaw - a.sunPath.yawOfBearing(bearing)) < 1e-6 &&
      Math.abs(a.player.pitch - pitch * Math.PI / 180) < 1e-6;
    await resize(390, 844);
    a.life.traffic.enabled = a.tod.auto = false;
    a.setHour(12);
    a.setElapsed(0);
    a.step(0);
    const { x, z } = a.player;
    el('v-riverside').click();
    a.step(0); a.step(0);
    check(matches(68, -9) && a.controls.eye === .75 && a.player.x === x && a.player.z === z &&
      a.tod.hour === 12, 'portrait A ' + pose());
    if (params.has('save')) {
      const image = await new Promise(resolve => a.pixel.renderer.domElement.toBlob(resolve));
      await send(image, 'file=portrait.png');
    }
    a.player.yaw += .4;
    const yaw = a.player.yaw;
    await resize(568, 320);
    check(a.player.yaw === yaw, 'rotation changed yaw');
    key(w, 'Digit6');
    check(matches(75, -11), 'landscape');
    await resize(390, 844);
    key(w, 'Digit6');
    check(matches(68, -9), 'portrait shortcut');
    const home = a.base.pose;
    a.base.moveTo(x + 2, z, home.yaw + .5, {force:true});
    a.setView('lunch');
    const moved = pose();
    key(w, 'Digit6');
    check(el('v-riverside').disabled && pose() === moved, 'relocated camp');
    a.base.reset();
    a.setView('lunch');
  }
  if (name !== 'picnic' && !baseline) {
    for (const width of [320,390,640,641]) {
      await resize(width,568);
      a.controls.walkTo({x:a.player.x+2,z:a.player.z});
      el('o-more').click();
      check(!a.controls.walking, 'walk while opening menu');
      el('o-help').click();
      check(el('guide').offsetHeight && w.document.activeElement === el('guide-back'), 'guide ' + width);
      panel(el('menu'),el('bar').getBoundingClientRect().top);
      el('guide-back').click();
      check(el('guide').hidden && w.document.activeElement === el('o-help'), 'guide return');
      if (el('v-pony')) {
        el('o-views').click();
        const view = el(width % 2 ? 'v-pony' : 'v-cafe');
        check(view.offsetHeight >= 44, 'destination hidden');
        view.click();
      }
      else for (const type of ['pointerdown','pointerup'])
        el('view').dispatchEvent(new w.PointerEvent(type,{pointerId:2,clientX:150,clientY:450,bubbles:true}));
      check(el('menu').classList.contains('hidden') && !a.controls.walking, 'dismiss ' + name);
    }
  }
  const labeled = !!el('o-time');
  el(labeled ? 'o-time' : 'o-more').click();
  if (labeled) {
    check(el('bar').children.length === (a.capture ? 5 : 4),name + ' dock groups');
    el('t-auto').click();
    const h = a.tod.hour;
    el('later').click();
    check(!a.tod.auto && Math.abs(a.tod.hour-h-.05)<.026 && el('time').getAttribute('aria-valuetext').includes('時'), 'manual time ' + name);
    el('earlier').click();
    el('season-row').parentElement.open = true;
  }
  for (const size of sizes) {
    await resize(...size);
    for (const button of el('bar').querySelectorAll('button')) {
      const r = button.getBoundingClientRect();
      if (labeled) check(r.width >= 48 && r.height >= 48 && button.textContent.trim(),name + ' small button ' + button.id + ' ' + r.width);
      check(r.left >= 0 && r.right <= w.innerWidth, name + ' ' + button.id + ' overflow');
    }
    panel(el('menu'), el('bar').getBoundingClientRect().top);
    check(el('time').offsetWidth && el('time').getBoundingClientRect().top >= 0, name + ' time clipped');
  }
  a.step?.(0);
  const before = pose();
  const input = el('time');
  if (a.capture) {
    check(+input.min === 0 && +input.max === 24 && +input.step === .05, 'day range');
    for (const [hour, label] of [[4.65, '04:39'], [24, '00:00'], [21, '21:00']]) {
      input.value = hour;
      input.dispatchEvent(new w.Event('input'));
      a.step(0);
      check(a.tod.hour === hour % 24 || Math.abs(a.tod.hour - hour) < 1e-10, 'hour input');
      check(el('time-label').textContent === label, name + ' time ' + label);
    }
  } else check(+input.min === 4.5 && +input.max === 20, name + ' daylight range');
  input.focus();
  check(key(el('time'), 'ArrowRight') && !a.controls.keys.ArrowRight, name + ' slider hijacked');
  for (let i = 0; i < 5; i++) a.step?.(.05);
  w.dispatchEvent(new w.KeyboardEvent('keyup', {code:'ArrowRight'}));
  for (const code of ['Digit6','Digit2','KeyP','KeyR','KeyB']) key(w, code, {metaKey:true});
  check(before === pose() && !a.capture?.busy, name + ' shortcut changed scene ' + before + ' ' + pose());
  key(el('time'), 'Escape');
  check(el('menu').classList.contains('hidden'), name + ' escape failed');
  key(w, 'KeyW', {shiftKey:true});
  check(a.controls.keys.KeyW, name + ' movement blocked');
  w.dispatchEvent(new w.KeyboardEvent('keyup', {code:'KeyW'}));
  check(!a.controls.keys.KeyW, name + ' stuck key');
  if (labeled) {
    el('o-more').click();
    const motion = el('motion');
    motion.value = 'less';
    motion.dispatchEvent(new w.Event('change'));
    el('look-toggle').click();
    el('menu-close').click();
    const yaw = a.player.yaw;
    const buttons = el('look-pad').children;
    check(buttons[1].offsetWidth >= 44, 'look button hidden');
    buttons[1].click();
    check(a.player.yaw > yaw, 'look left');
    buttons[3].click();
    a.controls.walkTo({x:a.player.x+3,z:a.player.z+2});
    a.step(.05);
    check(Math.abs(a.player.yaw-yaw)<1e-6 && !a.player.bobBlend && a.controls.reduced, 'motion reduction');
    a.controls.resetInput();
    el('o-more').click();
    el('look-toggle').click();
    motion.value = 'system';
    motion.dispatchEvent(new w.Event('change'));
    el('menu-close').click();
  }
  if (!a.capture) return;

  await resize(390, 844);
  const view = el('view');
  const geometry = () => [view.width, view.height, a.camera.aspect, a.camera.fov].join('/');
  const normal = geometry(), elapsed = a.clock?.elapsed;
  el('a-export').click();
  if (labeled) {
    check(geometry() === normal, 'screen framing ' + [w.innerWidth,w.innerHeight,normal,geometry(),el('x-screen').getAttribute('aria-pressed')]);
    el('x-wide').click();
  }
  check(el('x-preview').contains(view) && view.width === 320 && view.height === 180 &&
    a.camera.aspect === 16/9 && a.clock?.elapsed === elapsed, name + ' preview projection');

  // Save through the real PNG path with an in-memory bridge, then compare all output pixels.
  const scratch = w.document.createElement('canvas');
  // 保存先と同じ不透明な2Dコンテキストで比較。WebKitの異なる描画経路での端数丸めを避ける。
  const ctx = scratch.getContext('2d', {alpha:false});
  const read = image => {
    ctx.drawImage(image, 0, 0, scratch.width, scratch.height);
    return ctx.getImageData(0, 0, scratch.width, scratch.height).data;
  };
  let blob, filename;
  const fetch = w.fetch;
  w.fetch = async (url, options) => {
    if (url.endsWith('/session')) return w.Response.json({protocol:2, token:'test'});
    if (url.includes('/save-blob?')) {
      filename = new URL(url).searchParams.get('filename');
      blob = options.body;
      return w.Response.json({ok:true, filename, mime:'image/png'});
    }
    return fetch(url, options);
  };
  try {
    const formats = labeled ? [['screen',591,1280],['tall',720,1280],['wide',1280,720]] : [['wide',1280,720]];
    for (const [mode,width,height] of formats) {
      if (labeled) el('x-' + mode).click();
      check(el('x-v1').disabled === (mode !== 'wide'), 'video aspect');
      scratch.width = width;
      scratch.height = height;
      ctx.imageSmoothingEnabled = false;
      const expected = read(view);
      blob = null;
      await a.exportPNG();
      check(blob && filename.includes('_2100_'), name + ' PNG time ' + filename);
      const saved = await w.createImageBitmap(blob);
      const actual = read(saved);
      check(saved.width === width && saved.height === height && actual.every((v,i) => v === expected[i]),
        name + ' PNG differs from preview ' + mode + ' ' + saved.width + 'x' + saved.height);
      saved.close();
    }
  } finally { w.fetch = fetch; }
  check(a.clock?.elapsed === elapsed && el('x-preview').contains(view), 'preview after save');
  for (const size of sizes) {
    await resize(...size);
    panel(el('export'), el('bar').getBoundingClientRect().top);
    const rect = view.getBoundingClientRect();
    check(rect.width > 0 && Math.abs(rect.width - rect.height * 16 / 9) < 1, 'preview stretched');
  }
  await resize(390, 844);
  el('o-more').click();
  check(geometry() === normal && !el('export').contains(view), name + ' menu restoration');
  el('a-export').click();
  el('x-close').click();
  check(geometry() === normal && !a.pixel.fixedSize, name + ' close restoration');
  el('a-export').click();
  key(w, 'Escape');
  check(geometry() === normal && el('export').classList.contains('hidden'), name + ' escape restoration');
  if (name === 'myoden') {
    // Touch on each half independently, then cancel one finger while looking around.
    const touch = (type, pointerId, clientX, clientY) => view.dispatchEvent(new w.PointerEvent(type,
      {pointerType:'touch', pointerId, clientX, clientY, bubbles:true, cancelable:true}));
    const {yaw, x, z} = a.player;
    touch('pointerdown', 10, 90, 400);
    touch('pointerdown', 11, 280, 400);
    touch('pointermove', 10, 90, 350);
    touch('pointermove', 11, 320, 400);
    a.step(.05);
    check(Math.hypot(a.player.x-x, a.player.z-z) > .05 && a.player.yaw !== yaw, 'dual touch');
    touch('pointercancel', 10, 90, 350);
    touch('pointerup', 11, 320, 400);
    a.step(.05);
    check(!a.controls.movedDistance && !el('joy').classList.contains('active'), 'touch cancel');
  }
}

// 秋の標準画質、ドット絵は着席、写実の妙典だけは夕景。KBは読み込み完了時の展開済みリソース。
const references = {
  myoden:         { maxKB:2080, image:[135,141,143,139,176,166,153,148,200,198,198,201] },
  'myoden-far':   { maxKB:2190, image:[118,131,131,124,154,159,163,158,207,211,206,202] },
  edogawa:        { maxKB:1620, image:[127,140,147,142,160,161,154,148,202,196,198,203] },
  nagisa:         { maxKB:1780, image:[129,135,133,130,144,111,142,101,196,176,189,122] },
  'real/myoden':  { maxKB:3530, image:[41,40,38,33,73,99,105,89,174,185,182,172] },
  'real/nagisa':  { maxKB:3230, image:[125,131,120,108,122,105,91,68,173,107,178,73] },
  'real/edogawa': { maxKB:3070, image:[126,135,140,133,141,144,140,134,179,174,174,178] }
};

// 画面を4×3に分割して、各区画の平均輝度をWebGLの左下から順に比較する。
function signature(pixels, width, height) {
  const values = Array(12).fill(0);
  for (let y=0, i=0; y<height; y++) for (let x=0; x<width; x++, i+=4) {
    const cell = Math.floor(y*3/height)*4 + Math.floor(x*4/width);
    values[cell] += (pixels[i] + 2*pixels[i+1] + pixels[i+2]) / 4;
  }
  return values.map(sum => Math.round(sum * 12 / (width * height)));
}

async function resumeTest(w, key, name) {
  const el = id => w.document.getElementById(id);
  const pose = a => [a.player.x,a.player.z,a.player.yaw,a.player.pitch,a.controls.eye,a.tod.hour];
  async function reload(action) {
    const old = w[key];
    action();
    for (let i=0; i<900 && (!w[key] || w[key] === old); i++) await wait(50);
    check(w[key] && w[key] !== old && w.location.hash === '#debug', 'reload ' + name);
    w[key].renderer?.setAnimationLoop(null);
    return w[key];
  }
  let a = w[key];
  const far = name === 'myoden-far';
  a.setView(name.endsWith('nagisa') ? 'cafe' : 'sunset');
  a.tod.auto = false;
  a.setHour(16.85);
  a.player.yaw += .21;
  const before = pose(a);
  function choose(field,value) {
    w.document.querySelector('input[name="'+field+'"][value="'+value+'"]').click();
  }
  choose('season','summer');
  if (far) {
    choose('tide','high');
    const confirm = w.confirm, save = w.Storage.prototype.setItem;
    let warned = false;
    w.Storage.prototype.setItem = () => { throw Error('no storage'); };
    w.confirm = () => { warned = true; return false; };
    el('apply-settings').click();
    w.confirm = confirm;
    w.Storage.prototype.setItem = save;
    check(warned && w[key] === a, 'storage warning');
  }
  if (a.renderer) choose('quality','low');
  a = await reload(() => el('apply-settings').click());
  check(!el('start') && pose(a).every((v,i) => Math.abs(v-before[i]) < 1e-5),
    name + ' restore ' + before + ' vs ' + pose(a));
  check(!w.sessionStorage.getItem('picnic-site:resume:1') && (!far || a.TIDE === 'high'), name + ' consume');
  if (far) {
    choose('tide','low');
    a = await reload(() => el('apply-settings').click());
    const { low,high } = a.data.water.tides;
    const g = a.data.files.near;
    let point;
    for (let x = g.x0+4; x < g.x0+g.w-4 && !point; x+=2)
      for (let z = g.z0+4; z < g.z0+g.h-4; z+=2) {
        const y = a.terrain.heightAt(x,z);
        if (y > low+.2 && y < high && !a.collider.solidAt(x,z,.3)) { point = {x,z}; break; }
      }
    check(point,'mudflat missing');
    Object.assign(a.player,point);
    choose('tide','high');
    a = await reload(() => el('apply-settings').click());
    check(a.terrain.heightAt(a.player.x,a.player.z) >= high+.15 && el('toast').textContent.includes('安全'), 'flood');
    await reload(() => w.location.reload());
    check(el('start'), 'ordinary reload restored previous visit');
  }
  await send(name + ' resume passed');
}

async function run(name, quality = 'medium', season = 'autumn', fail = false, tide = 'low', failDetail = false) {
  const real = name.startsWith('real/');
  const key = real ? '__real' : pages[name] || (name === 'picnic' ? '__picnic' : '__town');
  const frame = document.createElement('iframe');
  frame.width = params.has('interaction') ? 390 : 1280;
  frame.height = params.has('interaction') ? 844 : 720;
  frame.src = '/picnic-site/' + name + '.html?debug&tide=' + tide + '&quality=' + quality + '&season=' + season + (fail ? '&failWorker' : '') + (failDetail ? '&failDetail' : '') + '#debug';
  document.body.append(frame);
  const w = frame.contentWindow;
  const label = [name, real ? quality : season, failDetail ? 'detail fallback' : fail ? 'fallback' : tide === 'high' ? tide : ''].join(' ');
  try {
    for (let i = 0; i < 900 && !w[key] && !w.stats?.errors.length; i++) await wait(50);
    const a = w[key], s = w.stats;
    check(a, label + JSON.stringify(s) + w.document.body.innerText.slice(0, 180));
    const renderer = real ? a.renderer : a.pixel?.renderer;
    if (real) renderer.setAnimationLoop(null);
    const gl = renderer?.getContext() || w.document.querySelector('canvas').getContext('webgl2');
    const result = { label, ...s };
    if (real || pages[name]) {
      check(a.THREE.REVISION === params.get('revision'), 'wrong revision');
      check(s.jobs > 0 && (baseline || (fail ? s.failures : s.responses) === s.jobs), label + JSON.stringify(s));
    }
    if (params.has('interaction')) {
      await interactions(frame, w, a, name);
      check(!s.errors.length && !gl.getError(), label + JSON.stringify(s));
      if (!baseline && ['myoden-far','real/myoden','nagisa'].includes(name)) await resumeTest(w,key,name);
      await send(label + ' interactions passed');
      return;
    }
    if (real && params.has('delay') && !baseline) {
      const textures = renderer.info.memory.textures;
      await a.groundReady;
      const expected = {low:'512,512', medium:'1024,512', high:'1024,1024'};
      check(a.ground.sizes.join() === (failDetail ? '512,512' : expected[quality]) && !s.premature &&
        (s.detailRetries ?? 0) === (failDetail && !params.has('source') ? 1 : 0) &&
        renderer.info.memory.textures <= textures &&
        (s.detail ?? 0) === {low:0, medium:5, high:10}[quality], label + ' texture refinement ' + JSON.stringify(s));
      result.ground = a.ground.sizes;
    }
    if ((pages[name] || real) && params.has('delay')) {
      if (!baseline) {
        if (!params.has('source') && season === 'autumn' && quality === 'medium' && !fail) {
          check(s.initialKB > 0 && s.initialKB <= references[name].maxKB, name + ' startup KB ' + s.initialKB);
          check(s.readyMs > 0 && s.readyMs < 40000, name + ' startup time ' + s.readyMs);
        }
        check(s.queued && (real || a.started) && a.controls.eye === (real ? 1.6 : 1.55) &&
          !w.document.getElementById('start') && a.tod.hour === a.data.viewpoints.lunch.hour, name + ' early walk');
        if (name.endsWith('myoden')) check(Math.abs(a.player.yaw - a.sunPath.yawOfBearing(56)) < 1e-6, name + ' bridge bearing');
      }
      const loads = s.terrain;
      check(loads?.length === (name.endsWith('nagisa') ? 4 : 5) && new Set(loads.map(r => r.url)).size === loads.length &&
        Math.max(...loads.map(r => r.start)) < Math.min(...loads.map(r => r.end)), name + ' terrain requests ' + JSON.stringify(loads));
      if (!baseline && !params.has('source') && !params.has('lab'))
        check(s.sceneRequests === 1 && w.picnicSceneRequests?.size === 0, name + ' duplicate or unused preload');
      result.terrain = Math.round(Math.max(...loads.map(r => r.end)) - loads[0].start);
    }
    if (pages[name]) {
      if (name === 'myoden-far') check(a.TIDE === tide,'tide');
      a.pixel.setFixedSize({width:320, height:180});
      a.life.traffic.enabled = a.tod.auto = false;
      const draw = (t = 0) => { a.setElapsed(t); a.step(0); };
      const read = () => {
        const data = new Uint8Array(320 * 180 * 4);
        gl.readPixels(0, 0, 320, 180, gl.RGBA, gl.UNSIGNED_BYTE, data);
        check(data.some((v, i) => i % 4 === 0 && v !== data[0]), 'empty frame');
        return data;
      };
      const save = async view => {
        if (params.has('save') && !fail) {
          const blob = await new Promise(resolve => renderer.domElement.toBlob(resolve));
          await send(blob, 'file=' + name + '-' + season + (tide === 'high' ? '-high-' : '-') + view + '.png');
        }
      };
      const info = renderer.info;
      info.autoReset = false;
      for (const view of full && !fail ? ['lunch','sunset','night'] : ['lunch']) {
        a.setView(view === 'night' ? 'lunch' : view);
        if (view !== 'sunset') a.setHour(view === 'night' ? 21 : 12);
        a.controls.settle(); a.pixel.setOutline(true);
        draw(); draw(); info.reset(); draw();
        result[view] = info.render.calls;
        const pix = read();
        if (fail) check(pix.every((v,i) => v === originals[name][i]), 'fallback differs');
        else if (view === 'lunch') {
          originals[name] = pix;
          if (!baseline && season === 'autumn' && tide === 'low') result.image = signature(pix, 320, 180);
        }
        await save(view);
        if (view === 'lunch' && !fail && params.has('isolate')) {
          const volume = a.pixel.setVolumetric;
          a.pixel.setVolumetric = () => { a.pixel.uniforms.uVol.value = 0; };
          draw(); await save('noVolume');
          a.sun.castShadow = false;
          draw(); draw(); await save('noShadow');
          a.sun.castShadow = true;
          a.pixel.setVolumetric = volume;
          draw(); draw();
        }
        draw(6); const readback = read();
        check(pix.every((v,i) => v === readback[i]), 'loop differs ' + label + view);
        a.pixel.setOutline(false); info.reset(); draw();
        result[view + 'Off'] = info.render.calls;
        await save(view + 'Off');
        if (!baseline) check(result[view + 'Off'] < result[view], 'normal pass still rendered');
        if (view === 'lunch' && !fail && params.has('perf')) {
          a.pixel.setOutline(true);
          result.ms = await measure(gl, draw);
        }
      }
      if (full && !fail) {
        a.pixel.setOutline(true); a.setView('lunch'); a.setHour(12);
        a.player.yaw += 0.6; draw(); await save('side');
        if (!a.started) a.begin('lunch');
        a.player.yaw += 0.6;
        const x = a.player.x, z = a.player.z;
        a.controls.keys.KeyW = true;
        for (let i=0; i<20; i++) a.step(0.05);
        a.controls.keys.KeyW = false;
        draw(); await save('walk');
        check(Math.hypot(a.player.x-x, a.player.z-z) > 0.15, 'walk failed ' + name);
        if (name === 'nagisa') {
          a.setView('pony'); a.setHour(10.75); draw(1); await save('pony');
        }
        if (name === 'myoden' && w.document.getElementById('v-riverside')) {
          a.setView('riverside'); draw(); await save('river');
          check(Math.abs(a.player.pitch + 11*Math.PI/180) < 1e-6 && a.tod.hour === 12, 'river pose');
          const {x,z,yaw} = a.base.pose;
          a.base.moveTo(x+2,z,yaw+0.5,{force:true});
          a.setView('lunch');
          const movedYaw = a.player.yaw;
          a.setView('riverside');
          check(a.player.yaw === movedYaw && w.document.getElementById('v-riverside').disabled, 'camp override');
          a.base.reset();
          for (const width of [320,390]) {
            frame.width = width; frame.height = 844;
            await wait(55);
            const box = w.document.getElementById('bar').getBoundingClientRect();
            check(box.width > 0 && box.left >= 0 && box.right <= width, 'dock overflow ' + width);
          }
          frame.width = 1280; frame.height = 720;
        }
      }
      if (!fail && name === 'myoden' && season === 'autumn' && params.has('export')) await exportsTest(a,s);
    } else if (!real) a.step(0);
    else if (!baseline && params.has('delay') && quality === 'medium') {
      const sunset = name === 'real/myoden';
      a.setView(sunset ? 'sunset' : 'lunch');
      a.step(0);
      if (sunset) check(a.tod.hour === 16.65, 'sunset behind overpass');
      const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
      const pixels = new Uint8Array(width*height*4);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      result.image = signature(pixels, width, height);
      if (sunset) {
        const sun = a.sky.state.sunDir.clone().multiplyScalar(1000).add(a.camera.position).project(a.camera);
        const center = Math.floor((sun.y+1)*height/2) * width + Math.floor((sun.x+1)*width/2);
        check(pixels[center*4+2] > 235, 'sun disk obscured ' + pixels[center*4+2]);
        a.setView('photo');
        a.setHour(20);
        a.step(0);
        gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        const night = signature(pixels,width,height);
        check(night[1] > 10 && night[1] < 95 && night[9] > 15, 'night road or sky ' + night);
      }
    } else renderer.render(a.scene, a.camera);
    check(!gl.getError() && !gl.isContextLost() && !s.errors.length, label + ' GL ' + JSON.stringify(s));
    if (result.image && !params.has('source')) {
      const delta = result.image.map((v,i) => Math.abs(v - references[name].image[i]));
      result.meanError = delta.reduce((sum,v) => sum+v,0) / delta.length;
      check(result.meanError <= 12 && Math.max(...delta) <= 36, label + ' image changed ' + result.image);
    }
    await send(JSON.stringify(result));
  } finally { frame.remove(); }
}
// Run with the actual animation loop and click the same controls as a visitor.
async function liveTest() {
  const f = document.createElement('iframe');
  f.width = 1280; f.height = 720;
  f.src = '/picnic-site/myoden.html?season=autumn#debug';
  document.body.append(f);
  const w = f.contentWindow;
  async function until(ready, name) {
    for (let i=0; i<600 && !ready() && !w.stats?.errors.length; i++) await wait(50);
    check(ready() && !w.stats.errors.length, name + JSON.stringify(w.stats));
  }
  await until(() => w.__myoden?.clock.elapsed > 0.1, 'animation');
  const a = w.__myoden, el = id => w.document.getElementById(id);
  el('s-lunch').click();
  el('v-riverside').click();
  await until(() => a.started && el('v-riverside').classList.contains('on'), 'view button');
  w.dispatchEvent(new w.KeyboardEvent('keydown', {code:'Digit1'}));
  await until(() => el('v-lunch').classList.contains('on'), 'shortcut');
  const enabled = a.life.traffic.enabled;
  const normal = a.pixel.size;
  el('a-export').click();
  const fetch = w.fetch;
  let release;
  w.fetch = (url, options) => String(url).endsWith('/health')
    ? new Promise(resolve => { release = resolve; }) : fetch(url, options);
  el('x-v1').click();
  check(release && a.capture.state === 'preparing', 'health was not pending');
  el('rec-stop').click();
  await until(() => !a.capture.busy && !el('x-v1').disabled, 'stop during preparation');
  w.fetch = fetch;
  release(w.Response.json({protocol:2, ok:true}));
  await wait(80);
  check(!a.capture.busy && a.life.traffic.enabled === enabled && !a.pixel.fixedSize, 'late bridge response');
  el('x-v1').click();
  await until(() => a.capture.recording, 'start recording');
  const before = a.clock.elapsed;
  el('rec-stop').click();
  await until(() => !a.capture.busy && el('rec').classList.contains('hidden'), 'cancel recording');
  await until(() => a.clock.elapsed > before && !el('bar').classList.contains('rec-hide'), 'resume');
  check(a.life.traffic.enabled === enabled && !a.pixel.fixedSize && !el('x-png').disabled, 'restore after cancel');
  check(el('x-preview').contains(el('view')) && a.pixel.size.width === 320, 'preview after recording');
  el('x-close').click();
  check(a.pixel.size.width === normal.width && a.pixel.size.height === normal.height &&
    el('view').parentNode === w.document.body, 'restore full screen after cancel');
  f.remove();
  await send('live UI and clock restored');
}
async function labTest() {
  const f = document.createElement('iframe');
  f.src = '/picnic-site/dev/water-lab.html';
  document.body.append(f);
  const w = f.contentWindow;
  for (let i=0; i<600 && !w.labResults && !w.stats?.errors.length; i++) await wait(50);
  check(w.labResults && !w.stats.errors.length,JSON.stringify(w.stats));
  await send(JSON.stringify(w.labResults));
  for (const canvas of w.document.querySelectorAll('canvas')) {
    const png = await new Promise(resolve => canvas.toBlob(resolve));
    await send(png,'file=' + canvas.parentElement.textContent.trim() + '.png');
  }
}
async function galleries() {
  for (const [path, count] of [['index.html',6], ['real/index.html',3]]) {
    const f = document.createElement('iframe');
    f.src = '/picnic-site/' + path;
    f.width = 320; f.height = 568;
    await new Promise(resolve => { f.onload = resolve; document.body.append(f); });
    const d = f.contentDocument;
    const links = [...d.querySelectorAll('.places a')];
    const names = links.map(a => a.getAttribute('aria-label') || a.textContent.trim());
    check(new Set(names).size === (count === 6 ? 9 : 3), path + ' link names');
    check(d.images.length === count, path + ' preview count');
    for (const img of d.images) {
      img.loading = 'eager';
      await img.decode();
      check(img.naturalWidth === 640 && img.naturalHeight === 360 && img.alt, path + ' preview');
    }
    for (const width of [320,390,844,1280]) {
      f.width = width;
      await wait(40);
      check(d.documentElement.scrollWidth <= width && d.body.scrollWidth <= width, path + ' overflow ' + width);
      if (width === 320) check(links[0].getBoundingClientRect().bottom <= 568, path + ' first choice below fold');
      for (const a of links) {
        a.focus();
        check(a === d.activeElement && a.offsetHeight >= 44, path + ' inaccessible ' + a.href);
      }
    }
    f.remove();
    await send(path + ' gallery passed');
  }
}
try {
  if (params.has('interaction') && !baseline) await galleries();
  if (params.has('lab')) await labTest();
  if (params.has('live')) await liveTest();
  const names = params.has('lab') || params.has('live') ? [] : (params.get('pages') || null)?.split(',') || [...Object.keys(pages), 'real/myoden', 'real/nagisa', 'real/edogawa', 'picnic', 'town_3d'];
  for (const name of names) {
    await run(name);
    if (params.has('interaction')) continue;
    if (!baseline && name === 'real/myoden' && params.has('delay')) await run(name,'high','autumn',false,'low',true);
    if (full && name.startsWith('real/')) { await run(name,'low'); await run(name,'high'); }
    if (full && name === 'nagisa') await run(name, 'medium', 'winter');
    if (!baseline && name === 'myoden') await run(name,'medium','autumn',true);
    if (full && name === 'myoden') await run(name, 'medium', 'summer');
    if (full && name === 'myoden-far') await run(name, 'medium', 'autumn', false, 'high');
  }
  await send('PASS', 'done');
} catch (e) { await send(String(e) + ' ' + e.stack, 'done'); }
