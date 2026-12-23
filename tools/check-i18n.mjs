// Έλεγχος μεταφράσεων: node tools/check-i18n.mjs
// Βρίσκει κείμενα _t('…') χωρίς αγγλικά στο en.js, μεταφράσεις που δεν χρησιμοποιούνται και ελληνικό κείμενο έξω από _t().
import fs from 'fs';
const root = new URL('../', import.meta.url), read = f => fs.readFileSync(new URL(f, root), 'utf8');
const src = read('index.html') + '\n' + read('technique.js'), w = {};
new Function('window', read('en.js'))(w);
const GR = /[α-ωΑ-ΩάέήίόύώΆΈΉΊΌΎΏ]/, RE = /_t\('((?:[^'\\]|\\.)*)'/g;
const used = new Set([...src.matchAll(RE)].map(m => m[1].replace(/\\n/g, '\n').replace(/\\(.)/g, '$1')));
used.delete('Κείμενο {0}');
const ph = s => (s.match(/\{\d+\}/g) || []).sort().join();
const missing = [...used].filter(k => !(k in w.I18N)), unused = Object.keys(w.I18N).filter(k => !used.has(k) && k !== 'Ενότητες');
const params = [...used].filter(k => k in w.I18N && ph(k) !== ph(w.I18N[k]));
const bare = src.replace(RE, '').replace(/<style>[\s\S]*?<\/style>/g, '').replace(/\/\*[\s\S]*?\*\//g, '').split('\n')
  .map(l => l.replace(/(^|[\s;{}),])\/\/ .*$/, '')).filter(l => GR.test(l) && !/^\s*\w+:\{n:'[^']*',en:/.test(l)).map(l => (l.match(/.{0,30}[α-ωΑ-Ω][^'"`<]{0,40}/) || [''])[0]);
if (process.argv[2] === '--json') { console.log(JSON.stringify(missing)); process.exit(); }
console.log('κείμενα', used.size, '\nχωρίς αγγλικά', missing, '\nαχρησιμοποίητα', unused, '\nλάθος {n}', params, '\nέξω από _t()', bare);
const vA = (src.match(/const APPV=(\d+)/) || [])[1], vS = (read('sw.js').match(/VERSION = 'v(\d+)'/) || [])[1];
console.log('έκδοση', vA === vS ? vA : `ΔΙΑΦΕΡΕΙ: index.html ${vA}, sw.js ${vS}`);
process.exit(missing.length || params.length || vA !== vS ? 1 : 0);
