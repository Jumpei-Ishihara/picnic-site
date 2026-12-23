import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function copyDirFiltered(src, dest, exclude) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (exclude && exclude(srcPath, entry)) continue;
    if (entry.isDirectory()) copyDirFiltered(srcPath, destPath, exclude);
    else fs.copyFileSync(srcPath, destPath);
  }
}

function revision(filename) {
  return createHash('sha256').update(fs.readFileSync(filename)).digest('hex').slice(0, 16);
}

const groundDir = path.join(rootDir, 'real/assets/ground');
const groundRevisions = Object.fromEntries(fs.readdirSync(groundDir)
  .filter(name => /\.(webp|json)$/.test(name))
  .map(name => [name, revision(path.join(groundDir, name))]));

function scenePreload(filename) {
  const id = path.basename(filename, '.html');
  const directory = path.join(rootDir, 'scenes', id);
  const config = path.join(directory, 'scene.json');
  if (!fs.existsSync(config)) return '';
  const { near, mid } = JSON.parse(fs.readFileSync(config, 'utf8')).files;
  const base = path.relative(path.dirname(filename), directory).split(path.sep).join('/') + '/';
  const names = ['scene.json', near.height, mid.height, near.ground, near.groundColor, mid.color?.file].filter(Boolean);
  const urls = [...new Set(names)].map(name => {
    if (!/^[\w-]+\.(webp|json)$/.test(name) || !fs.existsSync(path.join(directory, name)))
      throw Error('Invalid scene resource: ' + name);
    return [base + name, revision(path.join(directory, name))];
  });
  // Start these alongside module downloads. The scene loader consumes each response once.
  return `<script>
    window.picnicSceneRequests = new Map(${JSON.stringify(urls)}.map(([url, version]) => {
      const source = url + '?v=' + version;
      const request = fetch(source, {cache:'force-cache'});
      request.catch(() => {});
      return [url, {source, request}];
    }));
  </script>`;
}

function picnicAssetsPlugin() {
  return {
    name: 'picnic-static-assets',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        // When bundled by Vite (dev or build), let Vite resolve 'three' from package.json
        // instead of the CDN importmap kept for zero-build python http.server compatibility.
        // Raw module links would cause Vite to build a second copy of the same assets.
        return html.replace(/<script\s+type=["']importmap["'][^>]*>[\s\S]*?<\/script>\s*/gi, '')
          .replace(/<!-- preload:start[\s\S]*?<!-- preload:end -->/g, '');
      }
    },
    writeBundle({ dir }) {
      const dist = path.resolve(rootDir, dir);
      copyDirFiltered(
        path.join(rootDir, 'scenes'),
        path.join(dist, 'scenes'),
        (_p, entry) => !entry.isDirectory() && entry.name.endsWith('.png')
      );
      copyDirFiltered(path.join(rootDir, 'real', 'assets'), path.join(dist, 'real', 'assets'));
      // The entry page links to both legacy standalone pages. Their classic scripts
      // import the export client at runtime. Keep legacy/exports out of the site.
      for (const rel of ['legacy/picnic_3d.html', 'legacy/pixelart_2d.html',
        'engine/legacy-export.js', 'engine/bridge-client.js']) {
        fs.mkdirSync(path.dirname(path.join(dist,rel)), {recursive:true});
        fs.copyFileSync(path.join(rootDir,rel), path.join(dist,rel));
      }
      fs.copyFileSync(path.join(rootDir,'node_modules/three/LICENSE'), path.join(dist,'three-LICENSE.txt'));
    }
  };
}

export default defineConfig({
  base: './',
  define: { __PICNIC_GROUND_REVISIONS__: JSON.stringify(groundRevisions) },
  plugins: [picnicAssetsPlugin(), {
    name: 'picnic-scene-preload',
    apply: 'build',
    transformIndexHtml(html, { filename }) {
      return html.replace('</head>', scenePreload(filename) + '</head>');
    }
  }],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        // Keep stable Three.js code cacheable across scene and UI edits.
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'three-core', test: /[/\\]three[/\\]build[/\\]three\.core\.js$/ },
            { name: 'three-webgl', test: /[/\\]three[/\\]build[/\\]three\.module\.js$/ }
          ]
        }
      },
      input: {
        index: path.resolve(rootDir, 'index.html'),
        picnic: path.resolve(rootDir, 'picnic.html'),
        edogawa: path.resolve(rootDir, 'edogawa.html'),
        nagisa: path.resolve(rootDir, 'nagisa.html'),
        myoden: path.resolve(rootDir, 'myoden.html'),
        myodenFar: path.resolve(rootDir, 'myoden-far.html'),
        town3d: path.resolve(rootDir, 'town_3d.html'),
        realIndex: path.resolve(rootDir, 'real/index.html'),
        realEdogawa: path.resolve(rootDir, 'real/edogawa.html'),
        realNagisa: path.resolve(rootDir, 'real/nagisa.html'),
        realMyoden: path.resolve(rootDir, 'real/myoden.html')
      }
    }
  }
});
