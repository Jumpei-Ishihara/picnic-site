import { resolveView } from './site.js';

// 両レンダラーで視点の移動順と、歩き始めたときに立ち上がる条件を揃える。
export function createSitePlayer({ views, season, sunPath, base, controls, player,
  setHour, lieDown, markView, standingEye, onView, sheetViews = ['lunch'] }) {
  let travel = 0;
  function setView(name, animate = false) {
    const from = player.yaw;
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
    controls.faceForward?.();
    if (animate && !(controls.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches)) controls.easeTurn(from);
    markView(name);
  }
  function startWalk(site) {
    setView('lunch');
    controls.setEye(standingEye);
    if (!base.isHome) return;
    if (site === 'myoden') player.yaw = sunPath.yawOfBearing(innerWidth < innerHeight ? 50 : 56);
    controls.faceForward?.();
    player.pitch = (site === 'nagisa' ? -3 : -1) * Math.PI / 180;
    markView(null);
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
  function hourFor(name) {
    return sheetViews.includes(name) ? null : resolveView(name, views[name], season, sunPath, null).hour;
  }
  return { setView, startWalk, update, hourFor, resetTravel() { travel = 0; } };
}
