// 端末設定の変更にも追従。足音・移動距離は変えずに、視点の揺れだけを抑える。
export function bindMotion(settings, controls) {
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const key = 'picnic-site:motion';
  const label = document.createElement('label');
  label.className = 'motion';
  label.innerHTML = `カメラの動き<select id="motion">
    <option value="system">端末に合わせる</option>
    <option value="less">少なくする</option>
    <option value="normal">通常</option></select>`;
  const select = label.querySelector('select');
  try { select.value = localStorage.getItem(key) || 'system'; } catch { /* 端末に合わせる */ }
  if (!select.value) select.value = 'system';
  function sync() {
    controls.reduced = select.value === 'system' ? media.matches : select.value === 'less';
    document.body.classList.toggle('reduced',controls.reduced);
    if (controls.reduced) controls.settle();
  }
  select.onchange = () => {
    sync();
    try { localStorage.setItem(key,select.value); } catch { /* この画面でのみ有効 */ }
  };
  media.addEventListener('change',sync);
  sync();

  const pad = document.createElement('div');
  pad.id = 'look-pad';
  pad.hidden = true;
  pad.setAttribute('role','group');
  pad.setAttribute('aria-label','見回し');
  const toggle = document.createElement('button');
  toggle.id = 'look-toggle';
  toggle.textContent = '見回しボタン';
  toggle.setAttribute('aria-controls',pad.id);
  toggle.setAttribute('aria-pressed','false');
  toggle.onclick = () => {
    pad.hidden = !pad.hidden;
    toggle.setAttribute('aria-pressed',String(!pad.hidden));
  };
  for (const [name,glyph,yaw,pitch] of [
    ['上を見る','↑',0,10],['左を見る','←',15,0],['正面に戻す','◎',0,0],
    ['右を見る','→',-15,0],['下を見る','↓',0,-10]
  ]) {
    const button = document.createElement('button');
    button.textContent = glyph;
    button.setAttribute('aria-label', name);
    button.onclick = () => controls.turn(yaw,pitch);
    pad.append(button);
  }
  settings.append(toggle,label);
  document.body.append(pad);
}
