(async function () {
  const app = document.getElementById('app'), q = document.getElementById('q'), cats = document.getElementById('cats');
  let all = [], cat = 'Tất cả';
  const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  function section(title, list, sub) {
    const s = FM.el('section', { class: 'blk' }, FM.el('h2', {}, title, sub ? FM.el('small', { text: sub }) : null));
    s.append(list.length ? FM.el('div', { class: 'grid' }, list.map(FM.card)) : FM.el('div', { class: 'empty', text: 'Không có model phù hợp.' })); return s;
  }
  function render() {
    const term = norm(q.value.trim()), filtering = term || cat !== 'Tất cả';
    const list = all.filter(m => (cat === 'Tất cả' || m.category === cat) && (!term || norm([m.name, m.description, m.author, m.category, ...m.tags].join(' ')).includes(term)));
    app.replaceChildren();
    if (!all.length) { app.append(FM.el('div', { class: 'notice', text: 'Chưa có model nào. Hãy thêm thư mục vào models/ (xem README).' })); return; }
    if (filtering) { app.append(section('Kết quả', list, list.length + ' model')); return; }
    const feat = all.filter(m => m.featured); if (feat.length) app.append(section('Featured Models', feat));
    app.append(section('Latest Models', all.slice(0, 12), all.length + ' model trong thư viện'));
  }
  try {
    all = await FM.loadModels();
    const names = ['Tất cả', ...[...new Set(all.map(m => m.category))].sort()];
    names.forEach(n => { const b = FM.el('button', { class: 'chip', type: 'button', 'aria-pressed': n === cat, text: n }); b.onclick = () => { cat = n; cats.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === b)); render(); }; cats.append(b); });
    let t; q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 120); });
    render();
  } catch (e) { app.replaceChildren(FM.el('div', { class: 'err', text: 'Lỗi: ' + e.message + '. Nếu mở file trực tiếp (file://), hãy chạy server cục bộ: npx serve .' })); }
})();
