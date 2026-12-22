import * as T from 'three/webgpu';
import { color, cos, mix, normalWorld, positionLocal, positionWorld, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import { createArchPipeBridge } from '../realsite/myoden-structures.js';
import { loadSite } from '../engine/site.js';
import { createFrameClock } from '../engine/frame-clock.js';

const width = 320, height = 180;
const status = document.querySelector('#status');
const clock = createFrameClock(6);
const results = { backends:[], samples:[] };

function build(data) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(47, width/height, 0.2, 950);
  camera.position.set(112, -1.6, 18);
  camera.lookAt(112, 3, -100);
  scene.background = new T.Color('#abcce4');
  scene.fog = new T.FogExp2('#c2d7e5', 0.0034);
  const level = data.water.levelY;
  const spec = data.landmarks.specials.pipeBridge;
  const { group } = createArchPipeBridge({
    toon: options => new T.MeshStandardMaterial(options),
    spec, heightAt: () => level-2, level
  });
  const mirror = group.clone();
  mirror.scale.y = -1;
  mirror.position.y = 2*level;
  const light = new T.DirectionalLight('#fff2cd', 2.8);
  light.position.set(-5,8,4);
  scene.add(group, mirror, light, new T.HemisphereLight('#e2f3ff','#bea17b',1.4));

  const phase = uniform(0);
  const p = positionWorld.xz;
  const waves = sin(p.x.mul(0.55).add(p.y.mul(1.7)).add(phase.mul(2)))
    .add(cos(p.x.mul(0.9).sub(p.y.mul(2.3)).add(phase.mul(3)))).mul(0.25).add(0.5);
  const water = new T.MeshBasicNodeMaterial({ transparent:true });
  const glint = smoothstep(0.87,0.99,waves);
  water.colorNode = mix(mix(color('#326082'),color('#72b8b8'),waves),color('#ffeaae'),glint);
  water.opacityNode = waves.mul(0.24).add(0.55);
  const plane = new T.Mesh(new T.PlaneGeometry(800,800),water);
  plane.rotation.x = -Math.PI/2;
  plane.position.set(112,level,-180);
  scene.add(plane);

  const blades = [];
  for (let i=0; i<85; i++) {
    const x = 103 + i*0.23, y = level-0.12, z = 6+Math.cos(i*37)*0.7;
    blades.push(x,y,z, x+0.13,y,z, x+Math.sin(i*5)*0.3,y+0.65+Math.cos(i*73)*0.4,z);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(blades,3));
  geo.computeVertexNormals();
  const grass = new T.MeshBasicNodeMaterial({ side:T.DoubleSide });
  const amount = positionLocal.y.sub(level).max(0);
  const bend = sin(positionLocal.x.mul(1.2).add(phase)).mul(amount).mul(0.3);
  grass.positionNode = positionLocal.add(vec3(bend,0,0));
  grass.colorNode = mix(color('#344f39'),color('#c0c560'),amount);
  scene.add(new T.Mesh(geo,grass));
  const normals = new T.MeshBasicNodeMaterial({ side:T.DoubleSide });
  normals.colorNode = normalWorld.mul(0.5).add(0.5);
  return { scene, camera, phase, normals };
}

function compare(a,b) {
  let pixels = 0, total = 0;
  for (let i=0; i<a.length; i+=4) {
    let sum = 0;
    for (let j=0; j<3; j++) sum += Math.abs(a[i+j]-b[i+j]);
    if (sum) pixels++;
    total += sum;
  }
  return { pixels, mae:total/(width*height*3) };
}

async function main() {
  const data = await loadSite('myoden','../scenes/myoden/');
  const views = [];
  const adapter = await navigator.gpu?.requestAdapter();
  for (const forceWebGL of adapter ? [true,false] : [true]) {
    const renderer = new T.WebGPURenderer({forceWebGL,antialias:false});
    await renderer.init();
    const name = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
    if (!forceWebGL && name !== 'WebGPU') { renderer.dispose(); break; }
    renderer.setSize(width,height,false);
    const { scene, camera, phase, normals } = build(data);
    const section = document.createElement('section');
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    section.textContent = name;
    section.append(canvas);
    document.querySelector('main').append(section);
    function draw(t, normal = false) {
      phase.value = clock.sample(t).loopT*Math.PI/3;
      scene.overrideMaterial = normal ? normals : null;
      renderer.render(scene,camera);
      ctx.drawImage(renderer.domElement,0,0);
      return ctx.getImageData(0,0,width,height).data;
    }
    await renderer.compileAsync(scene,camera);
    const initial = draw(0);
    const loop = compare(initial,draw(6));
    const motion = compare(initial,draw(1.5));
    const pass = compare(initial,draw(0,true));
    if (loop.pixels || !motion.pixels || !pass.pixels) throw Error(name + ' の描画または周期が不正です');
    views.push(draw);
    results.backends.push({name,loop,motion,pass});
  }
  if (views.length === 2) {
    for (const [seconds,normal] of [[0,false],[1.5,false],[0,true]]) {
      const diff = compare(views[0](seconds,normal),views[1](seconds,normal));
      results.samples.push({seconds,normal,...diff});
    }
  }
  const time = document.querySelector('#time'), normal = document.querySelector('#normals');
  function redraw() {
    const t = +time.value/30;
    document.querySelector('#timeText').textContent = t.toFixed(2) + ' 秒';
    for (const draw of views) draw(t,normal.checked);
  }
  time.oninput = normal.onchange = redraw;
  redraw();
  status.textContent = '0秒と6秒の画素差は0。' + (views.length > 1
    ? '両方式の開始時の平均色差は ' + results.samples[0].mae.toFixed(3) + ' / 255 です。'
    : 'この環境ではWebGPUを利用できないため、WebGL2のみ表示します。');
  window.labResults = results;
}
main().catch(error => { status.textContent = error.message; console.error(error); });
