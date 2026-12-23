// 地形の準備中にも選べる。最後に押したボタンを準備完了時に一度だけ実行する。
/**
 * @typedef {import('./site.js').SiteId} SiteId
 * @typedef {(view:string|null)=>void} Begin
 * @param {{init:()=>void}} audio
 * @param {SiteId} id
 */
export function bindSceneStart(audio, id) {
  const card = document.getElementById('start');
  const bar = document.getElementById('bar');
  const title = card?.querySelector('h1');
  const instructions = card?.querySelector('small');
  const panel = title?.parentElement;
  if (!card || !bar || !title || !panel || !instructions) throw Error('開始画面の要素がありません');
  bar.inert = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'scene-title');
  title.id = 'scene-title';
  const buttons = card.querySelectorAll('button');
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'この場所について・操作方法';
  const link = instructions.querySelector('a');
  if (link) {
    const prev = link.previousSibling;
    if (prev?.nodeType === Node.TEXT_NODE) prev.textContent = prev.textContent?.replace(/ ／ $/, '') ?? '';
    link.className = 'edition';
  }
  details.append(summary, ...card.querySelectorAll('p'), instructions);
  const lead = document.createElement('p');
  lead.className = 'intro';
  lead.textContent = {
    myoden: '芝の上から、川に映る水管橋と行き交う電車を眺めます。',
    'myoden-far': '田尻の堤防から、干潟と小舟、対岸の妙典を眺めます。',
    edogawa: '鉄橋を渡る電車と、スカイツリーのそばに沈む夕日。',
    nagisa: '木陰の丘でひと休み。「景色」からポニーランドへ。'
  }[id];
  title.after(lead);
  const hint = document.createElement('small');
  const touch = matchMedia('(pointer: coarse)');
  function updateHint() {
    hint.textContent = touch.matches ? '左半分をドラッグして移動 ・ 右半分で見回す' : 'WASD または矢印で移動 ・ ドラッグで見回す';
  }
  updateHint();
  touch.addEventListener('change', updateHint);
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  panel.append(status, hint, details);
  if (link) panel.append(link);
  const list = document.createElement('a');
  list.textContent = '場所一覧へ';
  list.className = 'places-link';
  list.href = document.getElementById('a-export') ? 'index.html' : '../index.html';
  panel.append(list);
  card.classList.remove('hidden');
  /** @param {KeyboardEvent} event */
  function containFocus(event) {
    if (event.key !== 'Tab') return;
    const last = list;
    const first = buttons[0];
    if (event.shiftKey && event.target === first || !event.shiftKey && event.target === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
  card.addEventListener('keydown', containFocus);
  buttons[0].focus({ preventScroll:true });
  /** @type {HTMLButtonElement|null} */
  let pending = null;
  /** @type {Begin|undefined} */
  let begin;
  function launch() {
    if (!pending || !begin) return;
    const view = pending.id.slice(2);
    cancel();
    begin(view === 'walk' ? null : view);
  }
  /** @param {Event} event */
  function choose(event) {
    if (!(event.currentTarget instanceof HTMLButtonElement)) return;
    pending = event.currentTarget;
    audio.init(); // iOSでもユーザー操作の中で音声を有効にする
    if (!begin) {
      for (const button of buttons) button.setAttribute('aria-pressed', String(button === pending));
      status.textContent = pending.textContent?.trim() + ' を準備中…';
    }
    launch();
  }
  function cancel() {
    pending = null;
    card?.removeEventListener('keydown', containFocus);
    touch.removeEventListener('change', updateHint);
    for (const button of buttons) button.removeEventListener('click', choose);
  }
  for (const button of buttons) button.addEventListener('click', choose);
  /** @param {Begin} fn @param {() => void} [resume] */
  function ready(fn, resume) {
    if (!pending && resume) {
      cancel();
      fn(null);
      resume();
    } else {
      begin = fn;
      launch();
    }
  }
  return { ready, cancel };
}

/**
 * @param {string|null} view
 * @param {{site:SiteId, setView:(view:string)=>void, navigation:{startWalk:(id:SiteId)=>void},
 *   controls:{setMode:(mode:'walk')=>void}, isTouch:boolean, autoHide:{show:()=>void}}} options
 */
export function enterScene(view, { site, setView, navigation, controls, isTouch, autoHide }) {
  document.getElementById('start')?.remove();
  const bar = document.getElementById('bar');
  if (bar) bar.inert = false;
  if (view) setView(view);
  else navigation.startWalk(site);
  controls.setMode('walk');

  // 開始ボタンを削除した後のTabを、文書末尾から操作バーの先頭に戻す。
  const canvas = document.getElementById('view');
  if (canvas) {
    canvas.tabIndex = -1;
    canvas.setAttribute('aria-label', document.title);
    canvas.focus({ preventScroll:true });
  }
  autoHide.show();
}
