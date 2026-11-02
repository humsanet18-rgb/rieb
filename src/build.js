// Joins the engine, page and sample SVGs into one file that also opens offline by double-click.
const fs = require('fs'), path = require('path');
const here = __dirname, out = path.join(here, '..');
const safe = s => s.replace(/<\/script/gi, '<\\/script');
const samples = ['01', '02', '03', '04'].map(n => ({
  name: `Ba+1 ${n}.svg`, text: fs.readFileSync(`C:/Users/Le221/Documents/Ba+1 ${n}.svg`, 'utf8')
}));
const page = fs.readFileSync(path.join(here, 'app.html'), 'utf8')
  .replace('/*ENGINE*/', () => safe(fs.readFileSync(path.join(here, 'engine.js'), 'utf8')))
  .replace('/*SAMPLES*/', () => JSON.stringify(samples).replace(/</g, '\\u003c'));
fs.writeFileSync(path.join(out, 'rieb-snor-artifact.html'), page);
fs.writeFileSync(path.join(out, 'RiebSnor.html'),
  '<!doctype html><html lang="km"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body style="margin:0">' + page + '</body></html>');
console.log('built', (page.length / 1024).toFixed(0), 'KB');
