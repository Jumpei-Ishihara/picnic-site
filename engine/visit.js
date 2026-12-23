// 明示的な設定変更の間だけ、同じタブで一度使う。通常の再訪には適用しない。
import { SEASONS, SEASON_STORAGE } from './season.js';

const slot = 'picnic-site:resume:1';
export function validVisit(v, id, url, now) {
  return !!v && v.id === id && v.url === url && now >= v.at && now - v.at < 120000 &&
    [v.at,v.x,v.z,v.yaw,v.pitch,v.eye,v.hour].every(Number.isFinite) &&
    Math.max(Math.abs(v.x),Math.abs(v.z)) < 10000 && Math.abs(v.pitch) <= Math.PI/2 &&
    Math.abs(v.yaw) < 10000 && v.eye > 0 && v.eye <= 3 && v.hour >= 0 && v.hour <= 24 &&
    typeof v.auto === 'boolean' && typeof v.hash === 'string' && (!v.hash || v.hash.startsWith('#'));
}

function consume() {
  if (!location.hash.startsWith('#resume=')) return;
  const url = new URL(location.href), id = url.hash.slice(8);
  url.hash = '';
  try {
    const v = JSON.parse(sessionStorage.getItem(slot));
    if (validVisit(v, id, url.href, Date.now())) {
      sessionStorage.removeItem(slot);
      url.hash = v.hash;
      return v;
    }
  } catch { /* 通常の開始画面を使う */ }
  finally { history.replaceState(history.state, '', url); }
}

export function landing(x, z, collider, home) {
  // 水際・柵・木とシーン境界には、歩行時と同じ判定を使う。
  if (!collider.solidAt(x,z,.3)) return { x,z };
  for (let r = .5; r <= 12; r += .5) {
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI/12, px = x+r*Math.cos(a), pz = z+r*Math.sin(a);
      if (!collider.solidAt(px,pz,.3)) return { x:px, z:pz, moved:true };
    }
  }
  return { x:home.x, z:home.z, moved:true };
}

export function bindVisit({ season, seasons = SEASONS, seasonStorage = SEASON_STORAGE, quality, tide,
  controls, tod, collider, base, setHour, markView, toast, busy = () => false }) {
  const player = controls.player;
  const saved = consume();
  const settings = [];
  const apply = document.createElement('button');
  apply.id = 'apply-settings';
  apply.textContent = '適用して再読み込み';
  apply.disabled = true;
  function group(name, value, storage, options) {
    const row = document.getElementById(name + '-row');
    const heading = row.firstElementChild;
    row.replaceChildren(heading);
    row.setAttribute('role','group');
    row.setAttribute('aria-label',heading.textContent);
    row.classList.add('choices');
    for (const choice of Object.values(options)) {
      const label = document.createElement('label'), radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = name;
      radio.value = choice.key;
      radio.checked = choice.key === value;
      label.append(radio, choice.label);
      row.append(label);
    }
    const read = () => row.querySelector(':checked').value;
    settings.push({ name, value, storage, read });
    row.onchange = () => { apply.disabled = settings.every(s => s.read() === s.value); };
    row.after(apply);
  }
  group('season', season, seasonStorage, seasons);
  if (tide) group('tide', tide.value, tide.storage, [{ key:'low', label:'干潮' },{ key:'high', label:'満ち潮' }]);
  if (quality) group('quality', quality.value, quality.storage, quality.options);

  function navigate(url, replace) {
    if (busy()) return false;
    const hash = location.hash;
    url.hash = '';
    const { x,z,yaw,pitch } = player;
    try {
      const id = crypto.getRandomValues(new Uint32Array(3)).join('-');
      sessionStorage.setItem(slot, JSON.stringify({ id, at:Date.now(), url:url.href, hash,
        x,z,yaw,pitch,eye:controls.eye,hour:tod.hour,auto:tod.auto }));
      url.hash = 'resume=' + id;
    } catch {
      if (!confirm('現在地を保存できません。変更すると開始画面に戻ります。続けますか？')) return false;
      url.hash = hash;
    }
    if (replace) location.replace(url);
    else location.assign(url);
    return true;
  }
  apply.onclick = () => {
    const url = new URL(location.href);
    for (const s of settings) url.searchParams.set(s.name, s.read());
    if (navigate(url,true)) for (const s of settings) {
      if (s.read() !== s.value) try { localStorage.setItem(s.storage,s.read()); } catch { /* URL優先 */ }
    }
  };
  function resume() {
    const pos = landing(saved.x,saved.z,collider,base.pose);
    Object.assign(player, {x:pos.x,z:pos.z,yaw:saved.yaw,pitch:saved.pitch});
    controls.setEye(saved.eye,true);
    controls.settle();
    controls.faceForward();
    const slider = document.getElementById('time');
    if (saved.hour < +slider.min || saved.hour > +slider.max) {
      tod.fullDay = true;
      slider.min = '0';
      slider.max = '24';
    }
    setHour(saved.hour);
    tod.auto = saved.auto;
    document.getElementById('t-auto').setAttribute('aria-pressed',String(tod.auto));
    document.getElementById('t-auto').classList.toggle('on', tod.auto);
    markView(saved.eye < .5 ? 'nap' : null);
    toast.show(pos.moved ? '元の場所に立てないため、安全な場所へ移動しました' : '同じ場所から再開しました');
  }
  let edition;
  if (!tide) {
    edition = document.createElement('div');
    edition.className = 'switch-edition';
    const link = document.createElement('button');
    link.textContent = quality ? 'ドット絵版へ' : '写実版へ';
    const select = document.createElement('select');
    select.setAttribute('aria-label','写実版の季節');
    const unsupported = !['summer','autumn'].includes(season);
    if (unsupported) {
      select.add(new Option('季節を選択',''));
      select.add(new Option('秋','autumn'));
      select.add(new Option('初夏','summer'));
      edition.append('写実版は秋・初夏に対応します。',select);
      link.disabled = true;
      select.onchange = () => { link.disabled = !select.value; };
    }
    if (season === 'summer') edition.append(quality ? 'ドット絵版は7月です。' : '写実版は6月です。');
    link.onclick = () => {
      const url = new URL(location.href);
      url.pathname = url.pathname.replace(/(?:real\/)?([^/]+)$/, quality ? '$1' : 'real/$1');
      url.searchParams.set('season', unsupported ? select.value : season);
      navigate(url,false);
    };
    edition.append(link);
  }
  return { resume:saved ? resume : undefined, edition, quality };
}
