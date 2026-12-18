// node render_png.js <svg-dir> <png-dir>  — renders every SVG to a high-res PNG (transparent where SVG has no background)
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
(async () => {
  const [src, dst] = process.argv.slice(2); fs.mkdirSync(dst, { recursive: true });
  const b = await chromium.launch(); const files = [];
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.svg') && files.push(path.join(d, e.name)));
  walk(src);
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8'); const [w, h] = s.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number);
    const k = 2400 / Math.max(w, h);
    const p = await b.newPage({ viewport: { width: Math.round(w * k), height: Math.round(h * k) } });
    await p.setContent(`<style>html,body{margin:0;background:transparent}svg{width:100vw;height:100vh;display:block}</style>${s}`);
    const out = path.join(dst, path.relative(src, f).replace(/\.svg$/, '.png')); fs.mkdirSync(path.dirname(out), { recursive: true });
    await p.screenshot({ path: out, omitBackground: true }); await p.close();
  }
  await b.close(); console.log(files.length, 'png');
})();
