import { bindMotion } from './motion.js';
import { fmtTime } from './ui.js';

const byId = id => document.getElementById(id);
const icons = {
  拠点:'M3 11h18l-2 9H5z M7 11l4-7m6 7-4-7M10 14v3m4-3v3',
  景色:'M2 19l7-12 5 8 3-5 5 9z M18 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  時刻:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
  撮影:'M2 8h5l2-3h6l2 3h5v12H2z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  設定:'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z'
};
function action(id, label, button = document.createElement('button')) {
  button.id = id;
  button.setAttribute('aria-label',label);
  button.innerHTML = `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"><path d="${icons[label]}"/></svg>${label}`;
  return button;
}

// 場所ごとの既存ボタンとキーボード操作を維持し、同じ目的の操作をまとめる。
export function createDock({ menu, panel, visit, navigation, tod, controls }) {
  const bar = byId('bar'), more = byId('o-more');
  document.body.classList.add('explore');
  const camp = action('o-camp','拠点'), views = action('o-views','景色'), time = action('o-time','時刻');
  const sections = new Map();
  for (const button of [camp,views,time,more]) {
    const section = document.createElement('section');
    section.id = button.id + '-content';
    sections.set(button,section);
  }
  const settings = sections.get(more);
  const clock = sections.get(time);
  const scene = sections.get(views);
  for (const view of document.querySelectorAll('button[id^="v-"]')) {
    const name = view.id.slice(2);
    const label = view.getAttribute('aria-label');
    view.dataset.label = label || view.textContent;
    if (label) view.append(' ' + label);
    if (name === 'lunch' || name === 'nap') sections.get(camp).append(view);
    else {
      const hour = navigation.hourFor(name);
      const text = hour == null ? '現在時刻' : fmtTime(hour);
      const stamp = document.createElement('span');
      stamp.textContent = text;
      view.setAttribute('aria-label',(label || view.textContent) + '　' + text);
      view.append(stamp);
      scene.append(view);
    }
  }
  sections.get(camp).append(byId('b-here'),byId('b-home'),byId('b-undo'));
  const slider = byId('time'), auto = byId('t-auto');
  const nudge = (sign,label) => {
    const b = document.createElement('button');
    b.id = sign > 0 ? 'later' : 'earlier';
    b.textContent = label;
    b.onclick = () => {
      const next = Math.round(tod.hour * 20) + sign;
      const lo = +slider.min * 20, hi = +slider.max * 20;
      slider.value = (next < lo ? hi - (hi === 480 ? 1 : 0) : next > hi ? lo : next) / 20;
      slider.dispatchEvent(new Event('input'));
    };
    return b;
  };
  auto.textContent = '自動進行';
  clock.append(byId('time-label'), slider, nudge(-1,'3分前'), nudge(1,'3分後'), auto);
  const options = document.createElement('details');
  options.innerHTML = '<summary>季節' + (byId('tide-row') ? '・潮位' : '') + (byId('quality-row') ? '・画質' : '') + '</summary>';
  for (const id of ['season-row','tide-row','quality-row','apply-settings']) if (byId(id)) options.append(byId(id));
  clock.append(options);
  const contrast = document.createElement('button');
  contrast.textContent = '背景を濃く';
  contrast.setAttribute('aria-pressed','false');
  contrast.onclick = () => contrast.setAttribute('aria-pressed',String(document.body.classList.toggle('opaque')));
  settings.append(byId('o-help'),byId('o-snd'),contrast);
  for (const toggle of [settings.querySelector('#o-snd'),byId('o-line')]) {
    if (!toggle) continue;
    const sync = () => toggle.setAttribute('aria-pressed',String(toggle.classList.contains('on')));
    toggle.addEventListener('click',sync);
    sync();
  }
  if (panel) settings.append(byId('o-line'),byId('o-px'));
  bindMotion(settings, controls);
  if (visit.quality) {
    const quality = document.createElement('button');
    quality.textContent = '画質・季節';
    quality.onclick = () => { time.click(); options.open = true; options.querySelector('summary').focus(); };
    settings.append(quality);
  }
  if (visit.edition) settings.append(visit.edition);
  const sources = document.createElement('details');
  sources.innerHTML = '<summary>出典と素材</summary>';
  sources.append(byId('credit'));
  settings.append(sources);
  const camera = byId('a-export');
  bar.replaceChildren(camp,views,time);
  if (panel) bar.append(action('a-export','撮影',camera));
  more.title = '操作説明・音・表示';
  bar.append(action('o-more','設定',more));
  bar.classList.add('labeled');
  bar.setAttribute('aria-label','散策の操作');
  bar.setAttribute('role','group');
  const heading = document.createElement('header');
  heading.innerHTML = '<strong id="menu-title"></strong><button id="menu-close" aria-label="閉じる">✕</button>';
  menu.replaceChildren(heading,...sections.values());
  const hud = byId('hud-tl');
  const list = document.createElement('a');
  list.href = panel ? 'index.html' : '../index.html';
  list.textContent = '‹ 場所一覧';
  hud.prepend(list);
  menu.after(hud);

  // 狭い画面では時刻操作を景色の先頭へ。ボタン自体を移すのでフォーカス順も一致する。
  const compact = matchMedia('(max-width:309px)');
  function layout() {
    if (panel && compact.matches) scene.prepend(time);
    else views.after(time);
  }
  layout();
  compact.addEventListener('change',layout);
  return { sections, select(button) {
    byId('menu-title').textContent = button.getAttribute('aria-label');
    for (const [b,section] of sections) section.hidden = b !== button;
    return sections.get(button);
  } };
}
