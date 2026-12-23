import { createDock } from './dock.js';
import { fmtTime, placeAboveDock, sceneKey } from './ui.js';

const byId = id => document.getElementById(id);

// 同じパネル内で説明を開く。PCの短いヒントの表示状態には依存しない。
function addGuide(menu) {
  const guide = document.createElement('section');
  guide.id = 'guide';
  guide.hidden = true;
  guide.innerHTML = `<header><button id="guide-back">‹ 戻る</button><strong>操作説明</strong></header>
    <div class="row"><button>タッチ</button><button>キーボード</button></div>
    <p>左半分をドラッグして移動、右半分をドラッグして見回します。地面をタップするとそこまで歩きます。</p>
    <p></p><p>景色を選んで移動できます。迷ったら「拠点に戻る」でシートへ。</p>`;
  menu.append(guide);
  const tabs = [...guide.querySelectorAll('.row button')];
  const paragraphs = guide.querySelectorAll('p');
  function choose(index) {
    tabs.forEach((button,i) => {
      button.setAttribute('aria-pressed', String(i === index));
      paragraphs[i].hidden = i !== index;
    });
  }
  tabs.forEach((button,i) => button.onclick = () => choose(i));
  function toggle(open) {
    guide.hidden = !open;
    menu.classList.toggle('reading', open);
    if (open) {
      paragraphs[1].textContent = byId('help').textContent;
      choose(matchMedia('(pointer:coarse)').matches ? 0 : 1);
      menu.scrollTop = 0;
      byId('guide-back').focus();
    } else byId('o-help').focus();
  }
  byId('o-help').onclick = () => toggle(true);
  byId('guide-back').onclick = () => toggle(false);
  return guide;
}

export function bindPanels(options) {
  const {menu, panel, canvas, controls, toast, tod, autoHide, onPreview, visit} = options;
  const dock = visit && createDock(options);
  const guide = addGuide(menu);
  const targets = new Map([[byId('o-more'), menu]]);
  if (dock) for (const button of dock.sections.keys()) targets.set(button,menu);
  if (panel) targets.set(byId('a-export'), panel);
  let active = null;
  const close = () => showPanel(null);
  if (dock) byId('menu-close').onclick = close;
  function showPanel(target, trigger = [...targets.keys()].find(b => targets.get(b) === target)) {
    const previous = active;
    active = trigger ?? null;
    guide.hidden = true;
    menu.classList.remove('reading');
    for (const [button,node] of targets) {
      node.classList.toggle('hidden', node !== target);
      button.classList.toggle('on', button === active);
      button.setAttribute('aria-expanded', String(button === active));
    }
    if (panel && (targets.get(previous) === panel) !== (target === panel)) onPreview(target === panel);
    if (target) {
      controls.resetInput();
      target.scrollTop = 0;
      placeAboveDock(target);
      autoHide.show();
      const part = dock && target === menu ? dock.select(active) : target;
      part.querySelector('button:not(:disabled),input')?.focus({preventScroll:true});
    } else if (previous) {
      const origin = previous.offsetWidth ? previous : byId('o-views');
      origin?.focus({preventScroll:true});
    }
  }
  for (const [button,node] of targets) {
    button.setAttribute('aria-controls', node.id);
    button.setAttribute('aria-expanded', 'false');
    button.onclick = () => {
      if (active === button) return close();
      byId('toast').classList.add('hidden');
      showPanel(node,button);
    };
  }
  byId('toast').setAttribute('role', 'status');
  document.addEventListener('click', e => {
    const view = e.target.closest?.('button[id^="v-"]');
    if (!view) return;
    close();
    toast.show((view.dataset.label || view.textContent) + '　' + fmtTime(tod.hour));
  });
  canvas.addEventListener('pointerdown', e => {
    if (!active) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    close();
  }, true);
  window.addEventListener('keydown', e => {
    if (active && e.code === 'Escape' && sceneKey(e)) {
      if (!guide.hidden) byId('guide-back').click();
      else close();
    }
  });
  const layout = () => { if (active) placeAboveDock(targets.get(active)); };
  window.addEventListener('resize', layout);
  new ResizeObserver(layout).observe(byId('bar'));
  return showPanel;
}
