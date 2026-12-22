// Intercept the pinned npm build, including the separate core module.
// Historical comparison pages can still use the original r160 fixture.
const fs = require('node:fs');
const path = require('node:path');
const build = path.join(__dirname, '../node_modules/three/build');
const base = 'https://cdn.jsdelivr.net/npm/three@' + require('../package.json').dependencies.three + '/build/';
const old = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
function file(url) {
  if (url === old) return process.env.THREE_LEGACY || '/private/tmp/picnic-three-r160.js';
  if (url === base + 'three.module.js') return process.env.THREE_LOCAL || path.join(build, 'three.module.js');
  if (url === base + 'three.core.js') return path.join(process.env.THREE_LOCAL ? path.dirname(process.env.THREE_LOCAL) : build, 'three.core.js');
}
module.exports = {
  matches: url => Boolean(file(url)),
  respond: request => request.respond({status:200, contentType:'application/javascript',
    headers:{'access-control-allow-origin':'*'}, body:fs.readFileSync(file(request.url()))})
};
