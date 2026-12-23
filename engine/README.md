# ドット絵ワールド共通エンジン

`town_3d.html`（ドット街さんぽ）から切り出した、場面に依存しない仕組みです。
実在4地点、写実3地点、街と川辺で必要な部品を共有します。

ES モジュールなので、ファイルを直接開くのではなくローカルサーバー経由で開いてください。

```bash
cd ~/picnic-site && python3 -m http.server 8790
```

Three.js r187を使います。Viteはnpm、直配信は各HTMLのimportmapから読み込みます。

2026-10-22の安全性・復旧・性能改修は [詳細設計・検証記録](../docs/REFACTOR_DESIGN.md) を参照してください。`capture.busy` は準備・録画・保存中を表し、`capture.recording` は録画中だけです。結果リンクは共通の `export-ui.js` が所有し、置換時に `dispose()` でBlobのURLを解放します。

## モジュール

| ファイル | 役割 | 主な関数 |
|---|---|---|
| `site.js` | 実在地点の読込、格子と単位の検証、季節と拠点に応じた視点変換 | `loadSite` `validateSite` `resolveView` |
| `site-player.js` | 着座、視点変更と歩き始めの姿勢 | `createSitePlayer` |
| `frame-clock.js` | 交通と経過時間の更新、録画用の周期サンプリング | `createFrameClock` |
| `pixel-scene.js` | 実在4地点の起動、更新、影・反射・本描画の順序、キャプチャ復帰 | `createPixelScene` |
| `pixel-kit.js` | 共通パレット、乱数、ドット絵テクスチャ、トゥーンマテリアル、素材ごとの3色塗り | `MASTER_PALETTE` `PPM` `mulberry32` `makePicker` `makeCanvas` `shade` `pixelTex` `createToon` `rampify` `RAMP` `glsl` |
| `pixel-renderer.js` | 低解像度描画 → 輪郭線・ディザ・減色（43色パレット または 各色N段階）→ 拡大。空気中の光の筋、明るい点のにじみ、縦長画面の視野補正も行う | `createPixelRenderer`（`setQuantize` `setVolumetric` `setBloom` `setGrade` `setSunRays`） |
| `sky.js` | 空（グラデーション・太陽・月・星）、遠景の山、雲、高い空のうろこ雲（`cirrus`）。広い場面では `radius`（空の球）と `cloudScale` を大きく、`mountains: 0` | `createSky` |
| `time-of-day.js` | 太陽と環境光、時刻キーフレームの連続補間。`sunPath` を渡すと実際の太陽・月を使い、`setShadowCenter` で影の範囲をカメラに追従させる | `createLights` `createTimeOfDay` `DEFAULT_TOD_KEYS` |
| `sun.js` | 実際の太陽・月の位置（日付・緯度経度・時刻から）、方位と場面の向きの変換 | `createSunPath` `solarPosition` `lunarPosition` `bearingToDir` |
| `terrain.js` | 高さの画像から作る地形（近景 1 m＋中景 4 m）。地面の種類からドット絵のテクスチャを焼く（焼く計算は `terrain-bake.js`。行を分けて最大 4 つの Web Worker で同時に焼き、焼けたら `ready` が解決する。ページは読み込み画面を消す前に `await terrain.ready`）。`photoMix` で空中写真の色を混ぜられる（色の表で `photo: true` の種類だけ）。中景も `files.mid.color`（2 m ごとの写真の色）があれば `midPhotoClasses` の種類に混ぜたテクスチャにする | `createHeightTerrain` `loadHeightField` `GROUND_LOOKS` |
| `trees.js` | 木と木漏れ日（影に葉のすき間）。近くの木は 1 本ずつ揺らし、遠くの木はまとめて描く。`foliage` で木ごとに季節の葉の色（null で冬の枝だけの木）。`crown: 'spread'` で低い所から枝を広げる傘形の樹冠（ケヤキ・桜） | `createLeafKit` `createForest` |
| `grass.js` | 風で揺れる草のまとめ描き（芝の房・ススキやオギの株・穂）。ループ周期で揺れる | `createSwayingGrass` |
| `structures.js` | 数値から組み立てる構造物：トラス橋・桁橋・橋脚、送電鉄塔と電線（たるみつき）、家並み（まとめ描き。`thinFrom` より先は遠いほど間引く）、窓の模様と夜の窓明かり、大観覧車（遠くでも消えないよう 1 ドットの線と点でも描く）、橋の外の線路（高架橋・道床）と、家を置かない線路の帯 | `createBridge` `createRailway` `railCorridor` `createPowerLines` `pylonGeometry` `createHouses` `windowTextures` `createFerrisWheel` `GeoBuilder` |
| `picnic-set.js` | ピクニックの持ち物（すべてのピクニックの場面で共通）：シート 200×140・カップ・パン・トート・ランチバッグ・クッションと枕・文庫本（ページがめくれる）・ランタン（夜に灯る）。季節で飲み物（秋冬はスープジャーと湯気、春夏は冷たいお茶）と帽子・ひざ掛け | `createPicnicSet` `createSteam` `SHEET` `SIT_BACK` `EYE_SIT` |
| `basecamp.js` | 拠点（レジャーシートと持ち物の組）を好きな場所へ移す。地面の傾きに合わせて傾け、水の上・急な坂（1:5 より急）・当たり判定のある所には敷かない。場所は場面ごとに localStorage に覚える。シートを基準にした視点は `fromHome` で読み替える。シートの下の草を隠す `instanceHider`、ボタンと B キーの `bindBaseCampUI` | `createBaseCamp` `instanceHider` `bindBaseCampUI` |
| `season.js` | 季節（春・夏・秋・冬）：日付、覚えた季節の読み出し（`?season=` か localStorage）、⚙️ のボタン、季節の太陽（色の表の読み替え）、架空の場面の太陽の弧、空の霞、地面・中景の色、樹種（桜・落葉樹・常緑樹）と葉の色、草の房・ヨシ・穂の色、生き物 | `getSeason` `bindSeasonUI` `seasonalSunPath` `dayArc` `SKY` `seasonGroundLooks` `seasonMidLooks` `treeKind` `foliageColors` `lifeSeason` |
| `backdrop.js` | 遠景の影絵（塔・鉄骨の塔・山・台地・家並み・点ごとに方位と高さを持つ輪郭 `profile`（長い橋））を方位と見かけの大きさを合わせて立てる。時間帯と逆光で色を変える | `createBackdrop` |
| `collision.js` | 円（プレイヤー）と四角・円の当たり判定、障害物を避ける経路探索（A*） | `createCollider` `circleRect` `findPath` |
| `water.js` | ドット絵の水面（旧版の作り方：細かく強い波、波で歪む反射、屈折で見せる川底、深さで変わる水の色、川底の光、岸の泡、きらめきの筋、波紋）。広い川向けに `shape`（水際の形）・`depthBounds`・`clarity`（濁り）・`waveFade`（遠くの波で反射を乱さない） | `createPixelWater` |
| `player.js` | 歩行操作（キーボード、ドラッグ見回し、スマホのスティック、タップした場所へ経路を探して歩く、おまかせ散策、歩行の揺れ、起伏・座る目線） | `createPlayerController` |
| `audio.js` | 合成音（足音・水音・風・遠くの電車の響き・鳥・トビ・秋の虫・猫・チャイム） | `createAudio`（`setBed('wind' / 'rumble')` `cricket` `kite`） |
| `bridge-client.js` | Originを限定したローカルブリッジの認証・POST、毎回のヘルス確認、元形式を保ったアップロード | `createBridgeClient` |
| `worker-task.js` | Workerの生成・送信・実行・期限切れの代替処理と終了 | `runWorkerTask` |
| `legacy-export.js` | 旧2D・旧3Dの確定保存名・ブラウザ保存要求・結果不明の表示、古い応答の排除 | `updateLegacyExportStatus` |
| `export-ui.js` | 5場面共通の書き出しUI、失敗時復旧、結果リンクの寿命管理 | `bindExportUI` `createExportUI` |
| `panels.js`・`dock.js` | パネルの排他制御、操作説明、実在地点の操作バー | `bindPanels` `createDock` |
| `motion.js` | カメラの動きの低減、見回しボタン | `bindMotion` |
| `visit.js` | 季節・潮位・画質、版切り替え、同一タブの一度限りの復元 | `bindVisit` `landing` |
| `capture.js` | PNG とループ動画の書き出し。動画は320×180を4倍、PNGは実在地点で比率選択可。~/Downloads へはブリッジ経由、無ければブラウザのダウンロード | `createCapture` |
| `ui.js` + `ui.css` | 下部バー、通知、時刻スライダー、パネル、スタート画面、スティックの見た目 | `bindButton` `createToast` `bindTimeControls` `fmtTime` |

## 最小の組み立て方

```js
import * as THREE from 'three';
import { mulberry32, createToon } from './engine/pixel-kit.js';
import { createPixelRenderer } from './engine/pixel-renderer.js';
import { createSky } from './engine/sky.js';
import { createLights, createTimeOfDay } from './engine/time-of-day.js';
import { createCollider } from './engine/collision.js';
import { createPlayerController } from './engine/player.js';

const rnd = mulberry32(1);
const toon = createToon();
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xb6dcf6, 22, 72);
const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 320);
camera.rotation.order = 'YXZ';
const canvas = document.getElementById('view');

const pixel = createPixelRenderer({ canvas, scene, camera });
const { sun, hemi } = createLights(scene);
const sky = createSky(scene, { rnd });
pixel.hideInNormalPass.add(sky.mesh);
const tod = createTimeOfDay({ scene, sky, sun, hemi, onApply: ({ night }) => { /* 明かりなど */ } });

const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), toon({ color: '#5fa04a' }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const collider = createCollider();
collider.setBounds(-20, -20, 20, 20);
const controls = createPlayerController({ canvas, camera, scene, collider, start: { x: 0, z: 5 }, tapTargets: [ground] });

let last = performance.now(), elapsed = 0;
requestAnimationFrame(function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; elapsed += dt;
  tod.update(dt);
  controls.update(dt);
  sky.update(dt, elapsed, camera.position);
  pixel.render();
  requestAnimationFrame(frame);
});
```

## 画面UI（`ui.css`）が前提とする要素

`ui.css` を読み込み、使う部品だけ置けば動きます。省いた部品は単に表示されません。

- `#view`：描画先の canvas
- `#menu` と `#export` は `placeAboveDock` でバーの上に配置する。ピクニックの5場面では `bindExportUI` が開閉をまとめて扱う。保存範囲を表示する間だけ `#view` を `#x-preview` に移し、閉じるときや録画前に元の親と順序に戻す。
- キーボード操作の入口では `sceneKey(event)` を確認する。押下状態の解除にはこの判定を使わない。
- `#hud-tl`（`.title` と `#loc`）：左上の場所表示
- `#bar`：下部バー。実在地点は拠点・景色・時刻・撮影（ドット絵版）・設定。狭い画面は時刻を景色内に移す
  - `#m-walk` `#m-stroll` `#s-pause`：モード切替と一時停止（`#s-pause.show` で表示）
  - `#time-label` `#time` `#t-auto`：時刻（`bindTimeControls` で結びつける）
- `#prompt`：近づいたときの「E: 入る」ボタン
- `#toast`：通知（`createToast`）
- `#help`：PC向けのヒント。設定内の操作説明は全幅共通の `#guide`
- `#joy` > `#joy-knob` + `#joy-label`：スマホのスティック（`createPlayerController` に要素を渡す）
- `#panel` > `.card`（`.tag` `h2` `#p-close`）：入ったときの内容パネル
- `#start` > `.card`（`.btns`）：スタート画面

## 旧版（legacy/picnic_3d.html）の光と水の作り方

`picnic.html` は旧版の美しさの要素を移植しています。

- **色**：`pixel.setPaletteOn(false)` と `pixel.setQuantize(32, 0.032)` で各色32段階に。43色パレットより光のグラデーションが残る。
- **素材ごとの3色**：`rampify(material)` を全トゥーン素材にかけ、光の当たり方を影・中間・光の3段階に分けて `RAMP` の色ずらしを掛ける（影は青紫、光は黄みへ）。時間帯の光の色・暗さは保ち、ランタンなどの灯りは上に足す。
- **空気中の光の筋**：`pixel.setVolumetric(sun, 強さ, 色)` を毎フレーム。視線に沿って影マップを調べるので、葉のすき間を通る光が筋になる。
- **逆光の構図**：`createTimeOfDay({ sunZ: -0.45 })` で太陽を北側に通すと、北を眺める視点で水面のきらめき・光の筋・葉の縁の光が見える（旧版の美しさの大きな要因）。

## 起伏のある地面と水面

- 地面が平らでない場面では、`createPlayerController` に `heightAt(x, z)` を渡すと目線が地形や橋に沿います。`setEye(h)` で目の高さを変えられます（座る・立つ）。
- 水面は `createPixelWater` で作り、毎フレーム `water.update(dt, elapsed, { sun, hemi, night, fog })` と、`pixel.render()` の直前に `water.renderReflection(pixel.size.width, pixel.size.height)` を呼びます。水深は `groundHeight(x, z)` から起動時に一度だけ計算します。
- 波・川底の光は `loop`（既定6秒）の周期で繰り返すので、ループ動画の継ぎ目が出ません。
- 波紋は `water.addRipple(x, z, 強さ, 大きさ)`。大きさ（既定 1）を上げると輪の幅・広がる速さ・最大の半径がその倍になる（傾きは同じ）。広い川で遠くの水面をタップしたときに、画面での見え方を近くと同じくらいにするのに使う。波紋は `waveFade` で波を弱めた遠くでも消えない。

## 実在の場所を描く広い場面（江戸川）

`tools/geo/build_scene.py` が作る `scenes/edogawa/` を読みます。組み立ての例は `edogawa.html`・`nagisa.html`（場面）と `dev/edogawa_p1.html`（P1 の確認用ページ）。

```js
const data = await (await fetch('scenes/edogawa/scene.json')).json();
const sunPath = createSunPath({ ...data.sun, upstreamBearing: data.frame.upstreamBearing });
const tod = createTimeOfDay({ scene, sky, sun, hemi, sunPath, fogFar: 1500, lightDistance: 150 });
const terrain = await createHeightTerrain({ scene, data, baseUrl: 'scenes/edogawa/', material: toon });
const backdrop = createBackdrop({ scene, items: data.landmarks.backdrop, upstreamBearing: data.frame.upstreamBearing });
// 毎フレーム
tod.setShadowCenter(camera.position);
backdrop.update({ horizon: sky.uniforms.uHor.value, top: sky.uniforms.uTop.value, sunDir: tod.state.sunDir, night: tod.night }, camera.position);
```

- カメラは `near 0.15`・`far 2600`、空は `radius 2400`、遠景は半径 約 1800 m の輪に立つ。中景の地形は原点から最大 約 1.5 km。
- 方位 b を向くカメラの yaw は `sunPath.yawOfBearing(b)`。
- 毎フレームの順番：`controls.update` → `camera.updateMatrixWorld()` → `tod.setShadowCenter` → `tod.update` → …（周期で繰り返すものには `elapsed % LOOP` を渡す）→ `pixel.prepareShadows()` → `water.renderReflection` → `pixel.render()`。この順でないと、視点を移した直後の 1 コマや、ループの継ぎ目で影・光の筋がわずかにずれる。
- 時間帯の色の表（`DEFAULT_TOD_KEYS`）は、`sunPath` があると日の出・南中・日の入りに合わせて読み替える（`sunPath.keyHour(h)`）。その日の実際の時刻で書いた表を使うときは `keyClock: 'real'`（江戸川・なぎさ公園は `realsite/look.js` の `EDO_TOD_KEYS`）。

## 書き出し（PNG・ループ動画）

`picnic.html` の 📷 書き出し（P: PNG / R: 6秒ループ録画）がこれを使っています。

```bash
node tools/export_server.js
```

- 許可Origin（既定は localhost:8790 / 127.0.0.1:8790）でブリッジ（`tools/export_server.js`）が動いていれば、書き出したファイルを ~/Downloads に直接保存します。`.mp4` は ffmpeg で H.264 に変換されます。通常起動は待機のみで、旧版の明示生成には `--generate-legacy` を使います。
- ブリッジが無ければ、ブラウザのダウンロードとして保存します（形式はブラウザ次第で mp4 または webm）。
- 録画中は `capture.elapsed()` を場面の時計にしてください（0 秒から始まるので、周期の倍数の長さなら最初と最後がつながります）。描画のたびに `capture.frame()` を呼びます。カメラは `controls.settle()` で静止させます。
- 表示寸法は書き出し、プレビュー、通常画面の順に優先します。書き出しとプレビューは `createCapture` の同じ描画寸法を使います。実在地点は `photoFrame` で通常画面の投影と保存寸法を分け、縦9対16なら180×320を720×1280に拡大します。PNGの保存後もプレビューを継続し、パネルを閉じた時点の画面サイズで通常の画角を再計算します。
- 録画の接続確認を待っている間も `stopVideo()` で中止できます。保存を開始した後は完了を待ちます。

## 注意

- `createPlayerController` は移動キー（WASD・矢印）だけを扱います。E・Esc・Space などの操作は場面側で `keydown` を受けてください（`town_3d.html` を参照）。
- 法線パスに描きたくないもの（空、パーティクル）は `pixel.hideInNormalPass` に追加します。追加しないと、そこにも輪郭線が出ます。
- `createSky` は渡した `rnd` で山と雲を並べます。同じ seed なら同じ見た目になります。
- 深度を書くもの（透明でも）には輪郭線が付きます。パーティクルは `depthWrite: false` にしてください。
- `python3 -m http.server` はキャッシュを抑止しないので、engine を書き換えた後は強制再読み込み（Cmd+Shift+R）してください。
