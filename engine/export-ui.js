import { bindButton, placeAboveDock, sceneKey } from './ui.js';

// 同じWebGLキャンバスを撮影枠に移す。別の時計や描画ループを持たない。
export function bindExportUI(options) {
  const { menu, panel, canvas, autoHide, capture } = options;
  const home = canvas.parentNode, next = canvas.nextSibling;
  const preview = panel.querySelector('#x-preview');
  let active = null;
  function showPanel(target) {
    if (target === active) return;
    const wasPreview = active === panel;
    active = target;
    for (const [node, id] of [[menu, 'o-more'], [panel, 'a-export']]) {
      node.classList.toggle('hidden', node !== target);
      const button = document.getElementById(id);
      button.classList.toggle('on', node === target);
      button.setAttribute('aria-expanded', String(node === target));
    }
    if (target === panel) {
      preview.prepend(canvas);
      capture.preview(true);
    } else if (wasPreview) {
      home.insertBefore(canvas, next);
      capture.preview(false);
    }
    if (target) {
      target.scrollTop = 0;
      placeAboveDock(target);
      autoHide.show();
    }
  }
  const ui = createExportUI({ ...options, showPanel });
  bindButton('o-more', () => showPanel(active === menu ? null : menu));
  bindButton('a-export', () => {
    showPanel(active === panel ? null : panel);
    if (active === panel) ui.refreshBridge();
  });
  bindButton('x-close', () => showPanel(null));
  bindButton('x-png', ui.png);
  bindButton('x-v1', () => ui.record(1));
  bindButton('x-v2', () => ui.record(2));
  bindButton('rec-stop', () => capture.stopVideo());
  window.addEventListener('keydown', e => {
    if (e.code === 'Escape' && sceneKey(e)) showPanel(null);
  });
  window.addEventListener('resize', () => { if (active) placeAboveDock(active); });
  return ui;
}

// Shared ownership of export results and UI restoration; scene logic stays in the caller.
export function createExportUI({ capture, controls, tod, toast, note, bridgeLabel, panel, recordingPanel, recordingTime, fileBase, loop, showPanel, beforeRecord = () => () => {} }) {
  let latest = null, running = false;
  const controlsIds = ['x-png', 'x-v1', 'x-v2'];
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
    try { controls.marker.visible = false; showResult(await capture.png(fileBase())); }
    catch (e) { error(e); }
    finally { controls.marker.visible = marker; enable(); running = false; }
  }
  async function record(cycles) {
    if (capture.recording) { capture.stopVideo(); return; }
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
