#!/usr/bin/env node
/* Tự chụp ảnh preview (640x480 jpg) cho model chưa có preview, bằng viewer thật + Chromium headless (Playwright).
 * Chạy trong GitHub Actions (deploy.yml). Chạy tay: npm i playwright && npx playwright install chromium && node scripts/make-previews.js [--all] */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const ROOT = path.resolve(__dirname, '..'); const ALL = process.argv.includes('--all');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.zip': 'application/zip' };
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.error('✖ Cần Playwright: npm i playwright && npx playwright install chromium'); process.exit(1); }
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models.json'), 'utf8')).models;
const todo = data.filter(m => ALL || !m.preview); if (!todo.length) { console.log('✔ Không có model nào cần tạo preview'); process.exit(0); }
const srv = http.createServer((req, res) => { const u = decodeURIComponent(req.url.split('?')[0]); const f = path.join(ROOT, u === '/' ? 'index.html' : u); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let fail = 0;
  for (const m of todo) {
    const p = await b.newPage({ viewport: { width: 700, height: 520 } });
    try {
      await p.goto(`http://127.0.0.1:${port}/model.html?id=${encodeURIComponent(m.id)}&autoload&capture${process.env.PV||""}`);
      await p.waitForFunction('window.__viewerReady || window.__lastError', null, { timeout: 180000 });
      if (await p.evaluate('window.__lastError')) throw new Error(await p.evaluate('window.__lastError'));
      await p.waitForTimeout(1200);
      const out = path.join(ROOT, 'models', m.id, m.previewFile && /\.jpe?g$/i.test(m.previewFile) ? m.previewFile : 'preview.jpg');
      await p.locator('.stage').screenshot({ path: out, type: 'jpeg', quality: 82 });
      console.log('✔ preview', m.id, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
    } catch (e) { fail++; console.error('✖ preview', m.id + ':', e.message); }
    await p.close();
  }
  await b.close(); srv.close(); process.exit(fail ? 1 : 0);
})();
