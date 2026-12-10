(async function () {
  const app = document.getElementById('app'), q = document.getElementById('q'), cats = document.getElementById('cats');
  let all = [], cat = 'Tất cả';
  const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  if (!FM.sb || !FM.sb.enabled) { app.replaceChildren(FM.el('div', { class: 'err', text: 'Tab Cộng đồng chưa được bật (thiếu cấu hình máy chủ).' })); return; }
  function render() {
    const term = norm(q.value.trim());
    const list = all.filter(r => (cat === 'Tất cả' || r.category === cat) && (!term || norm([r.name, r.description, r.author, r.category, ...(r.tags || [])].join(' ')).includes(term)));
    app.replaceChildren();
    if (!all.length) { app.append(FM.el('div', { class: 'empty' }, 'Chưa có model cộng đồng nào được duyệt. ', FM.el('a', { href: 'upload.html', style: 'text-decoration:underline', text: 'Hãy là người đầu tiên đăng!' }))); return; }
    const s = FM.el('section', { class: 'blk' }, FM.el('h2', {}, term || cat !== 'Tất cả' ? 'Kết quả' : 'Mới nhất', FM.el('small', { text: list.length + ' model' })));
    s.append(list.length ? FM.el('div', { class: 'grid' }, list.map(FM.sb.card)) : FM.el('div', { class: 'empty', text: 'Không có model phù hợp.' })); app.append(s);
  }
  try {
    const r = await FM.sb.rest('community_models?select=id,name,description,category,tags,author,size_bytes,preview_path,created_at&status=eq.approved&order=created_at.desc&limit=200');
    all = await r.json(); if (!Array.isArray(all)) all = [];
    ['Tất cả', ...[...new Set(all.map(m => m.category))].sort()].forEach(n => { const b = FM.el('button', { class: 'chip', type: 'button', 'aria-pressed': n === cat, text: n }); b.onclick = () => { cat = n; cats.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === b)); render(); }; cats.append(b); });
    let t; q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 120); });
    render();
  } catch (e) { app.replaceChildren(FM.el('div', { class: 'err', text: 'Lỗi: ' + e.message })); }
})();
