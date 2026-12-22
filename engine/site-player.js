import { resolveView } from './site.js';

// 両レンダラーで視点の移動順と、歩き始めたときに立ち上がる条件を揃える。
export function createSitePlayer({ views, season, sunPath, base, controls, player,
  setHour, lieDown, markView, standingEye, onView, sheetViews = ['lunch'] }) {
  let travel = 0;
  function setView(name) {
    travel = 0;
    if (name === 'nap') return lieDown();
    const v = resolveView(name, views[name], season, sunPath, sheetViews.includes(name) ? base : null);
    if (!sheetViews.includes(name)) setHour(v.hour);
    controls.cancelWalk();
    if (controls.mode !== 'walk') controls.setMode('walk');
    Object.assign(player, v.pose, { pitch:v.pitch });
    onView?.(v);
    controls.setEye(v.eye, true);
    controls.settle();
    markView(name);
  }
  function update(dt) {
    controls.update(dt);
    if (controls.eye >= 1.5) { travel = 0; return; }
    travel += controls.movedDistance;
    if (controls.walking || travel > 0.15) {
      controls.setEye(standingEye);
      player.pitch = 0;
      markView(null);
      travel = 0;
    }
  }
  return { setView, update, resetTravel() { travel = 0; } };
}
