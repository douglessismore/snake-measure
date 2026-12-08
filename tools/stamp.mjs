// Run before publishing: node tools/stamp.mjs. Stamps every script and stylesheet
// address in index.html with a new version, so a phone that kept the old files
// fetches the new ones as soon as it has the new page.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const v = Math.floor(Date.now() / 1000).toString(36), page = 'docs/index.html';
const map = { imports: Object.fromEntries(readdirSync('docs/js').filter((f) => f.endsWith('.js') && f !== 'app.js').map((f) => [`./js/${f}`, `./js/${f}?v=${v}`])) };
const s = readFileSync(page, 'utf8')
  .replace(/<script type="importmap">.*?<\/script>\n/s, '')
  .replace(/css\/app\.css(\?v=\w+)?"/, `css/app.css?v=${v}"`)
  .replace(/<script type="module" src="js\/app\.js(\?v=\w+)?"><\/script>/, `<script type="importmap">${JSON.stringify(map)}</script>\n<script type="module" src="js/app.js?v=${v}"></script>`);
writeFileSync(page, s);
console.log(v);
