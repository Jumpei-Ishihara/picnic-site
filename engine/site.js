// @ts-check
/** @typedef {'myoden'|'myoden-far'|'edogawa'|'nagisa'} SiteId */
/** @typedef {{x:number,z:number,bearing:number,pitch:number,eye:number,hour:number,floorY?:number}} View */
/** @typedef {{x0:number,z0:number,w:number,h:number,step:number,height:string}} Grid */
/**
 * @typedef {object} Site
 * @property {number} version
 * @property {{origin:{lat:number,lon:number,tp:number},upstreamBearing:number,axes:string}} frame
 * @property {{near:Grid,mid:Grid}} files
 * @property {{levelY:number,tides?:{low:number,high:number}}} water
 * @property {Record<string,View>} viewpoints
 * @property {string[]} attribution
 */
const midStep = { edogawa:4, nagisa:8, myoden:8, 'myoden-far':8 };

/** @param {SiteId} id @param {Site} data */
export function validateSite(id, data) {
  /** @param {string} field */
  function invalid(field) { throw Error(id + ' のシーンデータが不正です（' + field + '）'); }
  if (!Object.hasOwn(midStep, id) || data?.version !== 1) invalid('version');
  const { origin, upstreamBearing, axes } = data.frame ?? {};
  if (![origin?.lat, origin?.lon, origin?.tp, upstreamBearing].every(Number.isFinite)
    || Math.abs(origin.lat) > 90 || Math.abs(origin.lon) > 180 || upstreamBearing < 0 || upstreamBearing >= 360
    || !/1 単位 = 1 m/.test(axes)) invalid('frame');
  for (const part of /** @type {const} */ (['near', 'mid'])) {
    const g = data.files?.[part];
    if (!g || ![g.x0, g.z0].every(Number.isFinite) || ![g.w, g.h].every(n => Number.isInteger(n) && n >= 2)
      || g.step !== (part === 'near' ? 1 : midStep[id]) || !/^[\w-]+\.webp$/.test(g.height)) invalid(part);
  }
  const tides = data.water?.tides;
  if (!Number.isFinite(data.water?.levelY) || (id === 'myoden-far' &&
    (!tides || ![tides.low, tides.high].every(Number.isFinite) || tides.low >= tides.high))) invalid('water');
  if (!data.viewpoints?.lunch || !data.viewpoints.sunset) invalid('viewpoints');
  for (const [name, v] of Object.entries(data.viewpoints)) {
    if (!v || ![v.x,v.z,v.eye,v.pitch,v.bearing,v.hour].every(Number.isFinite) || v.eye <= 0 ||
      v.hour < 0 || v.hour > 24 || Math.abs(v.pitch) > 90 || (v.floorY !== undefined && !Number.isFinite(v.floorY))) invalid(name);
  }
  if (!Array.isArray(data.attribution) || !data.attribution.length || !data.attribution.every(s => typeof s === 'string' && s.trim())) invalid('attribution');
  return data;
}

// force-cache は以前のHTTPエラーも返すことがある。失敗したファイルだけ一度取り直す。
/** @param {string} source @param {Promise<Response>} [request] */
export async function fetchVersioned(source, request = fetch(source, { cache:'force-cache' })) {
  const response = await request;
  return response.ok ? response : fetch(source, { cache:'reload' });
}

// Vite版の先読みを1回だけ使う。未ビルド時と再試行時には直接取得する。
/** @param {string} url */
export function fetchSceneResource(url) {
  const requests = /** @type {{picnicSceneRequests?:Map<string, {source:string, request:Promise<Response>}>}} */ (globalThis).picnicSceneRequests;
  const entry = requests?.get(url);
  requests?.delete(url);
  return entry ? fetchVersioned(entry.source, entry.request) : fetch(url);
}

/** @param {SiteId} id @param {string} [base] */
export async function loadSite(id, base = 'scenes/' + id + '/') {
  const response = await fetchSceneResource(base + 'scene.json');
  if (!response.ok) throw Error(id + ' の読み込みに失敗しました（HTTP ' + response.status + '）');
  return validateSite(id, await response.json());
}

/**
 * @param {string} name
 * @param {View} view
 * @param {string} season
 * @param {{sunset:number,sunAt:(h:number)=>{azimuth:number},yawOfBearing:(bearing:number)=>number}} sun
 * @param {{fromHome:(x:number,z:number,yaw:number)=>{x:number,z:number,yaw:number}} | null} camp
 */
export function resolveView(name, view, season, sun, camp) {
  const seasonal = name === 'sunset' && season !== 'autumn';
  const hour = seasonal ? sun.sunset - 0.2 : view.hour;
  const yaw = sun.yawOfBearing(seasonal ? sun.sunAt(hour).azimuth : view.bearing);
  const { x, z, eye, floorY } = view;
  const pose = camp ? camp.fromHome(x,z,yaw) : { x,z,yaw };
  return { pose, pitch:view.pitch * Math.PI / 180, eye, hour, floorY };
}
