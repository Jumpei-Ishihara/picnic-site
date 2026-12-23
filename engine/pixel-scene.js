import { createCapture } from './capture.js';
import { createFrameClock, lanternDusk } from './frame-clock.js';

// 施設や動物の構築は地点側が所有する。ここではコマごとの更新順だけを決める。
export function createPixelScene({ canvas, pixel, camera, scene, sun, sky, backdrop, sunPath, tod, look,
  water, level, life, leafKit, picnicSet, controls, player, navigation, toast, timeUI, loop,
  started, updateSound, updateSite, zoneName, locationLabel }) {
  const clock = createFrameClock(loop);
  let zoneX = Infinity, zoneZ = Infinity;
  function render(loopT) {
    leafKit.update(loopT, sun);
    pixel.prepareShadows();
    water.renderReflection(pixel.size.width, pixel.size.height);
    pixel.render();
  }
  const capture = createCapture({
    canvas, pixel,
    renderOnce(time) { look.update(); render(clock.sample(time).loopT); },
    prepareVideo: () => step(0, { fixedTime:0 }),
    renderAt: t => step(0, { fixedTime:t }),
    beforeVideo() {
      const enabled = life.traffic.enabled, auto = tod.auto;
      controls.cancelWalk();
      controls.settle();
      water.clearRipples();
      life.traffic.enabled = false;
      tod.auto = false;
      return () => {
        life.traffic.enabled = enabled;
        tod.auto = auto;
        step(0);
      };
    }
  });

  function step(dt, { fixedTime = null } = {}) {
    if (fixedTime === null && (capture.fixedTimestep || (capture.busy && !capture.recording))) return;
    const time = fixedTime ?? capture.elapsed();
    const { elapsed, traffic, loopT } = time === null ? clock.advance(dt) : clock.sample(time);
    // 撮影時は保存した世界の時計・雲・交通を進めず、指定されたポーズだけを描く。
    if (time !== null) dt = 0;
    if (!started() && !controls.reduced) player.yaw += dt * 0.03;
    toast.update(dt);
    navigation.update(dt);
    camera.updateMatrixWorld();
    tod.setShadowCenter(camera.position);
    tod.update(dt);
    timeUI.update();
    sky.update(dt, elapsed, camera.position);
    const { night } = tod;
    backdrop.update({ horizon:sky.uniforms.uHor.value, top:sky.uniforms.uTop.value, sunDir:tod.state.sunDir, night }, camera.position);
    const lighting = look.update();
    updateSound(dt, lighting, elapsed);
    water.update(dt, loopT, { sun, night, warm:lighting.warm, fog:scene.fog });
    const sunElevation = sunPath.sunAt(tod.hour).elevation;
    picnicSet.update(loopT, { night, dusk:lanternDusk(sunElevation) });
    updateSite(loopT);
    life.update(loopT, traffic, { sunElevation, night, level });
    if (Math.hypot(player.x - zoneX, player.z - zoneZ) > 0.5) {
      zoneX = player.x; zoneZ = player.z;
      locationLabel.textContent = '📍 ' + zoneName(zoneX, zoneZ);
    }
    render(loopT);
    if (fixedTime === null) capture.frame();
  }

  async function start(ready) {
    navigation.setView('lunch');
    controls.setEye(1.55, true);
    await ready;
    document.getElementById('loading').remove();
    let last = performance.now();
    requestAnimationFrame(function frame(now) {
      step(Math.min(0.05, Math.max(0, (now - last) / 1000)));
      last = now;
      requestAnimationFrame(frame);
    });
  }
  return { step, capture, start, clock };
}
