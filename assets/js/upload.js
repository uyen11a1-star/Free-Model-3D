/* Trang "Đăng model": kiểm tra file GLB ngay trên trình duyệt, tự dựng ảnh xem trước, rồi gửi lên Supabase ở trạng thái "chờ duyệt".
   Mọi dữ liệu người dùng nhập đều hiển thị bằng textContent. Quyền ghi bị giới hạn bằng RLS phía server (chỉ thêm 'pending'). */
const { el, fmtBytes, fmtNum } = FM;
const app = document.getElementById('app');
const MAX_BYTES = 30 * 1024 * 1024, MAX_TRI = 1500000, DAILY = 3;
const CATS = ['Vehicles', 'Environment', 'Landmarks', 'Nature', 'Space', 'Props', 'Characters', 'Architecture', 'Khác'];
const LICS = [['CC-BY-4.0', 'CC BY 4.0 – dùng cả thương mại, phải ghi công'], ['CC-BY-NC-4.0', 'CC BY-NC 4.0 – chỉ phi thương mại, phải ghi công'], ['CC0-1.0', 'CC0 – phạm vi công cộng, dùng tự do']];
const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

if (!FM.sb || !FM.sb.enabled) {
  app.replaceChildren(el('div', { class: 'err', text: 'Tính năng đăng model chưa được bật (thiếu cấu hình máy chủ).' }));
} else build();

function build() {
  let file = null, buf = null, info = null, previewBlob = null, busy = false;
  const L = (t, f) => el('label', { class: 'fl', for: f }, t);
  const fFile = el('input', { type: 'file', id: 'f-file', accept: '.glb,model/gltf-binary' });
  const pv = el('div', { class: 'upv', hidden: true });
  const fName = el('input', { type: 'text', id: 'f-name', maxlength: 80, required: true, placeholder: 'Ví dụ: Kiếm hiệp sĩ' });
  const fCat = el('select', { id: 'f-cat' }, el('option', { value: '', text: '— Chọn danh mục —' }), CATS.map(c => el('option', { value: c, text: c })));
  const fLic = el('select', { id: 'f-lic' }, LICS.map(([v, t]) => el('option', { value: v, text: t })));
  const fAuth = el('input', { type: 'text', id: 'f-auth', maxlength: 60, placeholder: 'Tên hiển thị (có thể để trống = Ẩn danh)' });
  const fDesc = el('textarea', { id: 'f-desc', maxlength: 600, rows: 4, placeholder: 'Mô tả ngắn về model (tối đa 600 ký tự)' });
  const fTags = el('input', { type: 'text', id: 'f-tags', placeholder: 'Thẻ, cách nhau bằng dấu phẩy: sword, iron, medieval' });
  const fHp = el('input', { type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' });
  const fOk = el('input', { type: 'checkbox', id: 'f-ok' });
  const msg = el('div', { class: 'umsg', role: 'status', 'aria-live': 'polite' });
  const bar = el('i'), barBox = el('div', { class: 'bar-p', hidden: true, style: 'width:100%' }, bar);
  const go = el('button', { class: 'dl', type: 'submit', text: 'Gửi model để duyệt' });
  const show = (t, bad) => { msg.className = 'umsg' + (bad ? ' bad' : ''); msg.textContent = t || ''; };

  const form = el('form', { class: 'uform', novalidate: true },
    L('1. Chọn file model (.glb, tối đa 30 MB)', 'f-file'), fFile, pv,
    L('2. Tên model *', 'f-name'), fName,
    el('div', { class: 'two' }, el('div', {}, L('Danh mục', 'f-cat'), fCat), el('div', {}, L('Giấy phép', 'f-lic'), fLic)),
    L('Tác giả', 'f-auth'), fAuth, L('Mô tả', 'f-desc'), fDesc, L('Thẻ', 'f-tags'), fTags,
    el('div', { class: 'hp', 'aria-hidden': 'true' }, fHp),
    el('label', { class: 'ck' }, fOk, el('span', { text: 'Tôi là tác giả của model này hoặc có quyền chia sẻ nó theo giấy phép đã chọn. Model không chứa logo/thương hiệu, nhân vật có bản quyền, nội dung 18+ hoặc bạo lực.' })),
    el('div', { class: 'note', text: 'Model được chủ web duyệt thủ công trước khi hiện ở tab Cộng đồng (thường trong vài ngày). Mỗi trình duyệt gửi tối đa ' + DAILY + ' model mỗi ngày.' }),
    go, barBox, msg);
  app.replaceChildren(form);

  fFile.addEventListener('change', async () => {
    file = null; buf = null; info = null; previewBlob = null; pv.hidden = true; pv.replaceChildren(); show('');
    const f = fFile.files && fFile.files[0]; if (!f) return;
    if (!/\.glb$/i.test(f.name)) return show('Chỉ nhận file .glb. Nếu bạn có .obj/.fbx/.gltf, hãy chuyển sang GLB trước (ví dụ bằng Blender).', true);
    if (f.size > MAX_BYTES) return show('File quá lớn (' + fmtBytes(f.size) + '). Giới hạn là 30 MB.', true);
    if (f.size < 100) return show('File rỗng hoặc hỏng.', true);
    show('Đang kiểm tra và dựng ảnh xem trước…');
    try {
      const b = await f.arrayBuffer(), dv = new DataView(b);
      if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('Đây không phải file GLB hợp lệ.');
      if (dv.getUint32(4, true) !== 2) throw new Error('Chỉ hỗ trợ glTF phiên bản 2.0.');
      const r = await makePreview(b);
      if (r.tris > MAX_TRI) throw new Error('Model quá nặng (' + fmtNum(r.tris) + ' tam giác). Giới hạn là ' + fmtNum(MAX_TRI) + '. Hãy giảm bớt rồi thử lại.');
      file = f; buf = b; info = r; previewBlob = r.blob;
      pv.append(el('img', { src: URL.createObjectURL(r.blob), alt: 'Ảnh xem trước', width: 320, height: 240 }), el('div', { class: 'meta' }, el('span', { text: fmtBytes(f.size) }), el('span', { text: fmtNum(r.tris) + ' tam giác' })));
      pv.hidden = false;
      if (!fName.value) fName.value = f.name.replace(/\.glb$/i, '').replace(/[_-]+/g, ' ').slice(0, 80);
      show('File hợp lệ. Điền thông tin rồi bấm Gửi.');
    } catch (e) { console.error(e); show('Không đọc được file: ' + (e && e.message ? e.message : e), true); fFile.value = ''; }
  });

  form.addEventListener('submit', async ev => {
    ev.preventDefault(); if (busy) return;
    if (fHp.value) return show('Đã gửi.');   // bot điền ô ẩn
    if (!file) return show('Hãy chọn một file .glb hợp lệ trước.', true);
    const name = fName.value.trim(); if (name.length < 2) return show('Tên model cần từ 2 ký tự.', true);
    if (!fCat.value) return show('Hãy chọn danh mục.', true);
    if (!fOk.checked) return show('Bạn cần tick xác nhận bản quyền.', true);
    let hist = []; try { hist = JSON.parse(ls.get('fm_up') || '[]').filter(t => Date.now() - t < 864e5); } catch {}
    if (hist.length >= DAILY) return show('Bạn đã gửi đủ ' + DAILY + ' model trong 24 giờ qua. Hãy quay lại ngày mai.', true);
    busy = true; go.disabled = true; barBox.hidden = false; bar.style.width = '2%'; show('Đang tải lên… đừng đóng trang.');
    try {
      const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).replace(/[^a-z0-9-]/gi, ''), ym = new Date().toISOString().slice(0, 7).replace('-', '');
      const gp = 'u/' + ym + '/' + id + '.glb', pp = 'u/' + ym + '/' + id + '.jpg';
      await put(gp, file, 'model/gltf-binary', p => bar.style.width = (2 + p * 88) + '%');
      await put(pp, previewBlob, 'image/jpeg', p => bar.style.width = (90 + p * 8) + '%');
      const tags = fTags.value.split(',').map(t => t.trim().toLowerCase().slice(0, 24)).filter(Boolean).slice(0, 8);
      await FM.sb.rest('community_models', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ name, description: fDesc.value.trim().slice(0, 600), category: fCat.value, tags, license: fLic.value, author: fAuth.value.trim().slice(0, 60) || null, glb_path: gp, preview_path: pp, size_bytes: file.size }) });
      hist.push(Date.now()); ls.set('fm_up', JSON.stringify(hist)); bar.style.width = '100%';
      app.replaceChildren(el('div', { class: 'ok' }, el('h2', { text: 'Đã gửi thành công 🎉' }), el('p', { text: 'Model "' + name + '" đang chờ chủ web duyệt. Khi được duyệt, nó sẽ hiện ở tab Cộng đồng.' }),
        el('p', {}, el('a', { class: 'dl', style: 'display:inline-flex;width:auto;padding:0 24px;height:46px', href: 'community.html', text: 'Xem tab Cộng đồng' })), el('p', {}, el('a', { href: 'upload.html', text: 'Gửi thêm model khác' }))));
    } catch (e) { console.error(e); show('Gửi thất bại: ' + (e && e.message ? e.message : e), true); barBox.hidden = true; busy = false; go.disabled = false; }
  });
}

function put(path, blob, type, onp) {
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest();
    x.open('POST', FM.sb.base + '/storage/v1/object/community/' + path.split('/').map(encodeURIComponent).join('/'));
    const h = FM.sb.hdr({ 'Content-Type': type }); for (const k in h) x.setRequestHeader(k, h[k]);
    x.upload.onprogress = e => { if (e.lengthComputable) onp(e.loaded / e.total); };
    x.onload = () => x.status < 300 ? res() : rej(new Error('Tải file lên thất bại (HTTP ' + x.status + ')' + (x.responseText ? ': ' + String(x.responseText).slice(0, 160) : '')));
    x.onerror = () => rej(new Error('Mất kết nối khi tải lên. Kiểm tra mạng rồi thử lại.'));
    x.send(blob);
  });
}

async function makePreview(buffer) {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buffer, '', res, rej));
  const obj = gltf.scene; let tris = 0, meshes = 0;
  obj.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  if (!meshes) throw new Error('File không chứa mesh 3D nào.');
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  try {
    renderer.setPixelRatio(1); renderer.setSize(640, 480, false); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b1b22);
    const camera = new THREE.PerspectiveCamera(40, 640 / 480, 0.01, 5000);
    try { const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js'); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); } catch {}
    scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2a35, 0.5)); const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(3, 6, 4); scene.add(sun);
    scene.add(obj); obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3()), R = Math.max(size.length() / 2, size.y * 0.8, 1e-3);
    obj.position.sub(ctr);
    camera.position.set(R * 1.1, R * 0.75, R * 1.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.5).multiplyScalar(1.15); camera.near = R / 200; camera.far = R * 60; camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    const blob = await new Promise((res, rej) => renderer.domElement.toBlob(b => b ? res(b) : rej(new Error('Không tạo được ảnh xem trước.')), 'image/jpeg', 0.86));
    obj.traverse(o => { if (o.isMesh) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }); } });
    return { tris: Math.round(tris), blob };
  } finally { renderer.dispose(); try { renderer.forceContextLoss(); } catch {} }
}
