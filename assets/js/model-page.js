const { el, fmtBytes, fmtNum } = FM;
const app = document.getElementById('app');
const LIC = { 'CC-BY-NC-4.0': ['CC BY-NC 4.0', 'https://creativecommons.org/licenses/by-nc/4.0/', 'Được dùng phi thương mại, chỉnh sửa và chia sẻ lại; bắt buộc ghi công tác giả. Dùng thương mại cần được tác giả cho phép riêng.'], 'CC0-1.0': ['CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Phạm vi công cộng: dùng tự do, kể cả thương mại.'], 'CC-BY-4.0': ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', 'Được dùng cả thương mại, bắt buộc ghi công tác giả.'] };
const id = new URLSearchParams(location.search).get('id');
function fail(msg) { app.replaceChildren(el('div', { class: 'err', style: 'margin:30px 0', text: msg }), el('p', {}, el('a', { href: 'index.html', text: '← Về thư viện' }))); }
let models;
try { models = await FM.loadModels(); } catch (e) { fail(e.message); throw e; }
const m = models.find(x => x.id === id);
if (!m) { fail(id ? 'Không tìm thấy model "' + id + '".' : 'Thiếu tham số id. Ví dụ: model.html?id=ancient-tree'); }
else {
  document.title = m.name + ' – Free Model 3D';
  const lic = LIC[m.license];
  const loadBox = el('div', { class: 'ovl' }, el('img', { src: m.preview, alt: '' }), el('div', { text: 'Model chỉ được tải khi bạn bấm xem (tiết kiệm dung lượng)' }),
    el('button', { class: 'dl', type: 'button', style: 'width:auto;padding:0 26px;height:46px;pointer-events:auto', text: 'Xem 3D · tải ' + fmtBytes(m.sizeBytes) }), (m.uncompressedBytes || m.sizeBytes) > 20e6 ? el('div', { style: 'font-size:13px', text: 'Model chi tiết cao (' + fmtNum(m.triangles) + ' tam giác) – máy yếu có thể chậm, bạn vẫn tải được file về.' }) : null);
  const stage = el('div', { class: 'stage' }, loadBox);
  const tools = el('div', { class: 'tools', hidden: true });
  const btn = (t, f, p) => { const b = el('button', { class: 'tbtn', type: 'button', text: t }); if (p) b.setAttribute('aria-pressed', 'false'); b.onclick = () => f(b); return b; };
  const rows = [['Định dạng', m.format.join(', ')], ['Dung lượng', m.archive ? fmtBytes(m.sizeBytes) + ' (ZIP) · ' + fmtBytes(m.uncompressedBytes) + ' sau giải nén' : fmtBytes(m.sizeBytes)], ['Số tam giác', m.triangles != null ? fmtNum(m.triangles) : '—'], ['Số đỉnh', m.vertices ? fmtNum(m.vertices) : '—'],
    ['Kích thước', m.dimensions ? m.dimensions.map(v => +v.toPrecision(4)).join(' × ') + ' (đơn vị model)' : 'Chưa có dữ liệu'], ['Danh mục', m.category], ['Ngày đăng', m.date || '—']];
  const dlUrl = m.model;
  const dl = el('a', { class: 'dl', href: dlUrl, download: m.modelFile }, el('span', { text: m.archive ? 'Tải xuống ZIP (chứa ' + m.innerFile + ') · ' + fmtBytes(m.sizeBytes) : 'Tải xuống ' + m.format[0] + ' · ' + fmtBytes(m.sizeBytes) }));
  const rep = el('a', { class: 'rep', href: '#', target: '_blank', rel: 'noopener', text: '⚑ Báo lỗi model này' });
  rep.addEventListener('click', () => { rep.href = FM.reportUrl({ kind: 'model', model: m, error: window.__lastError }); });
  rep.href = FM.reportUrl({ kind: 'model', model: m });
  const info = el('div', { class: 'info' }, el('h1', { text: m.name }), el('div', { class: 'by', text: 'Tác giả: ' + m.author }), el('p', { class: 'd', text: m.description }), dl,
    el('div', { style: 'text-align:center;margin-top:10px' }, rep), el('table', { class: 'sp' }, rows.map(([a, b]) => el('tr', {}, el('td', { text: a }), el('td', { text: b })))),
    el('div', { class: 'lic' }, el('b', { text: 'Giấy phép: ' }), lic ? el('a', { href: lic[1], target: '_blank', rel: 'noopener', text: lic[0] }) : m.license, el('div', { style: 'margin-top:6px', text: lic ? lic[2] + ' Ghi công: "' + m.name + '" bởi ' + m.author + '.' : 'Xem điều khoản với tác giả trước khi sử dụng.' })),
    el('div', { class: 'pv' }, el('img', { src: m.preview, alt: 'Ảnh preview ' + m.name, width: 84, height: 63 }), el('span', { text: 'Ảnh preview' })));
  app.replaceChildren(el('div', { class: 'crumb' }, el('a', { href: 'index.html', text: 'Thư viện' }), ' / ', m.category, ' / ', m.name),
    el('div', { class: 'detail' }, el('div', {}, stage, el('div', { class: 'help', text: 'Kéo để xoay · cuộn/chụm để zoom · chuột phải hoặc hai ngón để di chuyển' })), info));
  const rel = models.filter(x => x.id !== m.id).sort((a, b) => (b.category === m.category) - (a.category === m.category)).slice(0, 4);
  if (rel.length) app.append(el('section', { class: 'blk' }, el('h2', { text: 'Model liên quan' }), el('div', { class: 'grid' }, rel.map(FM.card))));
  loadBox.querySelector('button').onclick = () => startViewer();
  if (new URLSearchParams(location.search).has('autoload')) startViewer();

  async function loadZip(GLTFLoader, bar, msg) {
    // Tải ZIP (nén không mất dữ liệu) rồi giải nén ngay trong trình duyệt; model giữ nguyên 100% chất lượng.
    const r = await fetch(m.model); if (!r.ok) throw new Error('Không tải được file model (HTTP ' + r.status + ')');
    const total = +r.headers.get('content-length') || m.sizeBytes, chunks = []; let got = 0; const rd = r.body.getReader();
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; bar.style.width = Math.min(95, got / total * 95) + '%'; }
    const zip = new Uint8Array(got); let o = 0; for (const c of chunks) { zip.set(c, o); o += c.length; }
    msg.textContent = 'Đang giải nén…'; await new Promise(r => setTimeout(r, 30));
    const { unzipSync } = await import('../vendor/fflate/fflate.js');
    const files = unzipSync(zip, { filter: f => f.name === m.innerFile && f.originalSize <= 300e6 });
    const data = files[m.innerFile]; if (!data) throw new Error('Không tìm thấy ' + m.innerFile + ' trong ZIP');
    bar.style.width = '100%'; msg.textContent = 'Đang dựng model…';
    return new Promise((res, rej) => new GLTFLoader().parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '', res, rej));
  }
  async function startViewer() {
    const bar = el('i'); const msg = el('div', { text: 'Đang tải thư viện 3D…' });
    loadBox.replaceChildren(msg, el('div', { class: 'bar-p' }, bar));
    try {
      const THREE = await import('three');
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
      msg.textContent = 'Đang tải model…';
      const low = (navigator.deviceMemory && navigator.deviceMemory <= 4) || /Android|iPhone|iPad/i.test(navigator.userAgent);
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: !low, powerPreference: 'default' });
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1.5 : 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
      const scene = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 5000);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2a35, 1.1)); const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(3, 6, 4); scene.add(sun);
      const gltf = m.archive ? await loadZip(GLTFLoader, bar, msg) : await new Promise((res, rej) => new GLTFLoader().load(m.model, res, ev => { if (ev.lengthComputable) { bar.style.width = (ev.loaded / ev.total * 100) + '%'; } }, e => rej(e.message ? e : new Error('Không tải được file model'))));
      const obj = gltf.scene; scene.add(obj);
      const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3()), R = Math.max(size.length() / 2, 1e-3);
      obj.position.sub(ctr); // đưa tâm model về gốc
      const mats = []; obj.traverse(o => { if (o.isMesh) { mats.push(o.material); } });
      const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.screenSpacePanning = true;
      const home = () => { camera.position.set(R * 1.1, R * 0.75, R * 1.5).multiplyScalar(1.15); controls.target.set(0, 0, 0); camera.near = R / 200; camera.far = R * 60; camera.updateProjectionMatrix(); controls.minDistance = R * 0.2; controls.maxDistance = R * 8; controls.update(); };
      home();
      stage.replaceChildren(renderer.domElement); stage.append(tools);
      renderer.domElement.setAttribute('aria-label', '3D viewer ' + m.name);
      let wire = false, spin = false;
      tools.append(btn('Reset', home), btn('Wireframe', b => { wire = !wire; mats.forEach(x => (Array.isArray(x) ? x : [x]).forEach(y => y.wireframe = wire)); b.setAttribute('aria-pressed', wire); }, true),
        btn('Tự xoay', b => { spin = !spin; controls.autoRotate = spin; controls.autoRotateSpeed = 2; b.setAttribute('aria-pressed', spin); }, true));
      tools.hidden = false;
      const fit = () => { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
      new ResizeObserver(fit).observe(stage); fit();
      let vis = true; new IntersectionObserver(e => vis = e[0].isIntersecting).observe(stage);
      renderer.setAnimationLoop(() => { if (!vis || document.hidden) return; controls.update(); renderer.render(scene, camera); });
      renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); stage.append(el('div', { class: 'ovl err', text: 'Mất ngữ cảnh WebGL (thiếu bộ nhớ GPU). Tải lại trang để xem tiếp.' })); });
      window.__viewerReady = true;
    } catch (e) {
      console.error(e); window.__lastError = e && e.message ? e.message : String(e);
      stage.replaceChildren(el('div', { class: 'ovl' }, el('a', { class: 'dl', style: 'width:auto;padding:0 22px;height:42px;font-size:15px;pointer-events:auto;order:2', href: FM.reportUrl({ kind: 'model', model: m, error: window.__lastError }), target: '_blank', rel: 'noopener', text: '⚑ Báo lỗi này' }), el('div', { class: 'err', text: 'Không thể hiển thị model: ' + (e && e.message ? e.message : e) + '. Bạn vẫn có thể tải file bằng nút Download.' })));
    }
  }
}
