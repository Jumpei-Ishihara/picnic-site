import { bindButton } from './ui.js';
import { bindPanels } from './panels.js';

// 現在の画面は、通常描画と同じ内部解像度・投影のまま表示領域に合わせる。
export function photoFrame(kind, width, height, screen) {
  if (kind === 'wide') return {width:1280,height:720,render:{width:320,height:180}};
  if (kind === 'tall') return {width:720,height:1280,render:{width:180,height:320}};
  const scale = Math.min(1280 / Math.max(width,height), Math.sqrt(921600 / (width * height)));
  return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale)),render:screen};
}

function photoControls({panel, capture, canvas, toast}) {
  const preview = panel.querySelector('#x-preview');
  const picker = document.createElement('div');
  picker.id = 'formats';
  picker.setAttribute('role','group');
  picker.setAttribute('aria-label','写真の比率');
  let kind;
  const frame = () => photoFrame(kind ?? (innerWidth < innerHeight ? 'screen' : 'wide'), innerWidth, innerHeight, capture.screenSize());
  const videos = panel.querySelectorAll('#x-v1,#x-v2');
  videos[0].textContent = '6秒動画';
  videos[1].textContent = '12秒動画';
  function refresh() {
    if (!preview.contains(canvas)) return;
    kind ??= innerWidth < innerHeight ? 'screen' : 'wide';
    const current = frame();
    const {width,height} = current;
    preview.querySelector('figcaption').textContent = '保存範囲　' + width + ' × ' + height + ' px';
    canvas.style.aspectRatio = width + '/' + height;
    canvas.style.width = 'min(100%, ' + (width / height * 43) + 'dvh)';
    for (const b of picker.children) b.setAttribute('aria-pressed',String(b.value === kind));
    for (const b of videos) b.disabled = kind !== 'wide';
    capture.preview(true,current);
  }
  for (const [value,text] of [['screen','今の画面'],['wide','横 16:9'],['tall','縦 9:16']]) {
    const button = document.createElement('button');
    button.id = 'x-' + value;
    button.value = value;
    button.textContent = text;
    button.onclick = () => { if (!capture.busy) { kind = value; refresh(); } };
    picker.append(button);
  }
  preview.before(picker);
  const hint = document.createElement('p');
  hint.textContent = '動画は横 16:9 のみ。6秒で1周します。';
  hint.className = 'ex-note';
  const copy = document.createElement('button');
  copy.id = 'x-credit';
  copy.textContent = '出典をコピー';
  copy.onclick = async () => {
    const credit = document.getElementById('credit').textContent;
    try {
      await navigator.clipboard.writeText(credit);
      toast.show('出典をコピーしました');
    } catch {
      const field = document.createElement('textarea');
      field.value = credit;
      field.readOnly = true;
      field.setAttribute('aria-label','出典');
      copy.replaceWith(field);
      field.select();
    }
  };
  panel.querySelector('.ex-row').after(hint);
  panel.append(copy);
  window.addEventListener('resize',refresh);
  return { refresh, frame, close() {
    canvas.style.removeProperty('width');
    canvas.style.removeProperty('aspect-ratio');
    capture.preview(false);
  } };
}

// 同じWebGLキャンバスを撮影枠に移す。別の時計や描画ループを持たない。
export function bindExportUI(options) {
  const { panel, canvas, capture } = options;
  const photo = options.visit && photoControls(options);
  const home = canvas.parentNode, next = canvas.nextSibling;
  const preview = panel.querySelector('#x-preview');
  const showPanel = bindPanels({ ...options, onPreview(open) {
    if (open) preview.prepend(canvas);
    else home.insertBefore(canvas, next);
    if (!photo) capture.preview(open);
    else if (open) photo.refresh();
    else photo.close();
    if (open) ui.refreshBridge();
  } });
  const ui = createExportUI({ ...options, showPanel, photo });
  bindButton('x-close', () => showPanel(null));
  bindButton('x-png', ui.png);
  bindButton('x-v1', () => ui.record(1));
  bindButton('x-v2', () => ui.record(2));
  bindButton('rec-stop', () => capture.stopVideo());
  return ui;
}

// Shared ownership of export results and UI restoration; scene logic stays in the caller.
export function createExportUI({ capture, photo, controls, tod, toast, note, bridgeLabel, panel, recordingPanel, recordingTime, fileBase, loop, showPanel, beforeRecord = () => () => {} }) {
  let latest = null, running = false;
  const controlsIds = ['x-png', 'x-v1', 'x-v2', 'x-wide', 'x-screen', 'x-tall'];
  function showResult(result) {
    latest?.dispose(); latest = result;
    const where = result.where === 'downloads' ? '~/Downloads に保存しました' : 'ブラウザのダウンロードに保存しました';
    toast.show(result.warning || `✅ ${where}`, result.warning ? 6 : 3);
    note.textContent = `✅ ${result.filename} — ${where} ${result.warning || ''} `;
    if (!result.url) return; // 連番から生成したMP4はローカル保存のみ
    const a = document.createElement('a'); a.href = result.url; a.download = result.downloadFilename || result.filename; a.textContent = result.sourceMime === 'video/webm' && result.mime === 'video/mp4' ? '元のWebMをもう一度保存' : 'もう一度保存'; note.append(a);
  }
  const error = e => toast.show('⚠️ ' + (e?.message || '書き出しに失敗しました'), 5);
  function disable() {
    const saved = controlsIds.map(id => { const el = document.getElementById(id); const was = el?.disabled; if (el) el.disabled = true; return [el, was]; });
    return () => { for (const [el, was] of saved) if (el) el.disabled = was; };
  }
  async function png() {
    if (running || capture.busy) return;
    running = true; const enable = disable(), marker = controls.marker.visible;
    try { controls.marker.visible = false; showResult(await capture.png(fileBase(), photo?.frame())); }
    catch (e) { error(e); }
    finally { controls.marker.visible = marker; enable(); running = false; }
  }
  async function record(cycles) {
    if (capture.recording) { capture.stopVideo(); return; }
    if (photo && !panel.classList.contains('hidden') && document.getElementById('x-v1').disabled) {
      toast.show('動画は「横 16:9」を選んでください');
      return;
    }
    if (running || capture.busy) return;
    running = true; const enable = disable(), wasAuto = tod.auto;
    const hidden = ['bar', 'help', 'hud-tl', 'menu', 'toast'].map(id => document.getElementById(id)).filter(Boolean).map(el => [el, el.classList.contains('rec-hide')]);
    let restore = () => {};
    try {
      if (tod.auto) document.getElementById('t-auto').click();
      restore = beforeRecord();
      recordingTime.textContent = '準備中…';
      showPanel(null); recordingPanel.classList.remove('hidden');
      for (const [el] of hidden) el.classList.add('rec-hide');
      document.getElementById('rec-stop')?.focus?.();
      const duration = loop * cycles;
      showResult(await capture.startVideo({ duration, filename: `${fileBase()}_${duration}s`, onProgress: (t, d) => { recordingTime.textContent = `${t.toFixed(1)} / ${d.toFixed(1)} 秒`; } }));
    } catch (e) { error(e); }
    finally {
      try { restore?.(); } catch (e) { error(e); }
      try { if (tod.auto !== wasAuto) document.getElementById('t-auto').click(); } catch (e) { error(e); }
      recordingPanel.classList.add('hidden');
      for (const [el, was] of hidden) el.classList.toggle('rec-hide', was);
      enable(); running = false; showPanel(panel);
    }
  }
  async function refreshBridge() {
    const available = await capture.bridgeAvailable();
    bridgeLabel.textContent = available ? '🟢 ~/Downloads に直接保存' : '⚪ ブラウザのダウンロードに保存';
    bridgeLabel.title = available || 'ローカルで node tools/export_server.js を起動すると直接保存できます';
  }
  return { png, record, refreshBridge, showResult, dispose() { latest?.dispose(); latest = null; note.textContent = ''; }, get busy() { return running || capture.busy; } };
}
