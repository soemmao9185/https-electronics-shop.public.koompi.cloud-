const $ = s => document.querySelector(s);
const app = $('#app');
let user = null, products = [], filter = { text: '', cat: '' };
let cart = {};
try { cart = JSON.parse(localStorage.getItem('cart')) || {}; } catch {}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = c => '$' + (c / 100).toFixed(2);
const STATUS = { awaiting_payment: 'រង់ចាំការបង់ប្រាក់', checking: 'កំពុងពិនិត្យវិក្កយបត្រ', paid: 'បានបង់ប្រាក់', rejected: 'បដិសេធ (សូមផ្ញើរូបម្ដងទៀត)', shipped: 'បានដឹកជញ្ជូន', cancelled: 'បានលុបចោល' };

function toast(m) {
  const t = $('#toast'); t.textContent = m; t.className = 'show';
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', 2500);
}
async function api(url, method = 'GET', body) {
  const opt = { method, headers: { 'X-Requested-With': 'shop' } };
  if (body instanceof FormData) opt.body = body;
  else if (body) { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  const r = await fetch(url, opt);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'មានបញ្ហា');
  return data;
}
function saveCart() {
  try { localStorage.setItem('cart', JSON.stringify(cart)); } catch {}
  nav();
}
function nav() {
  const n = Object.values(cart).reduce((a, b) => a + b, 0);
  $('#nav').innerHTML = `<a href="#/">ទំនិញ</a><a href="#/cart">🛒 កន្ត្រក (${n})</a>` + (user
    ? `<a href="#/orders">ការបញ្ជាទិញ</a>${user.is_admin ? '<a href="#/admin">Admin</a>' : ''}<span>👤 ${esc(user.name)}</span><a href="#/logout">ចាកចេញ</a>`
    : `<a href="#/login">ចូលគណនី</a><a href="#/register">ចុះឈ្មោះ</a>`);
}
const pic = p => `<div class="pic">${p.image_url ? `<img src="${esc(p.image_url)}" alt="${esc(p.name)}">` : esc(p.icon)}</div>`;

function drawGrid() {
  const list = products.filter(p => (!filter.cat || p.category === filter.cat) && p.name.toLowerCase().includes(filter.text.toLowerCase()));
  $('#grid').innerHTML = list.map(p => `<div class="card product">${pic(p)}<span class="muted">${esc(p.category)}</span>
    <b>${esc(p.name)}</b><span class="price">${money(p.price_cents)}</span><span class="muted">ស្តុក៖ ${p.stock}</span>
    <button data-add="${p.id}" ${p.stock ? '' : 'disabled'}>${p.stock ? 'ដាក់ក្នុងកន្ត្រក' : 'អស់ស្តុក'}</button></div>`).join('') || '<p>រកមិនឃើញទំនិញ</p>';
}

const views = {
  async home() {
    products = await api('/api/products');
    const cats = [...new Set(products.map(p => p.category))];
    app.innerHTML = `<div class="hero"><h1>គ្រឿងអេឡិចត្រូនិចគុណភាព</h1><p>ទូរស័ព្ទ កុំព្យូទ័រ ទូរទស្សន៍ និងគ្រឿងបន្លាស់</p></div>
      <div class="filters"><input id="search" placeholder="🔍 ស្វែងរកទំនិញ..." value="${esc(filter.text)}">
      ${['', ...cats].map(c => `<button class="${filter.cat === c ? '' : 'ghost'}" data-cat="${esc(c)}">${esc(c || 'ទាំងអស់')}</button>`).join('')}</div>
      <div class="grid" id="grid"></div>`;
    drawGrid();
    $('#search').oninput = e => { filter.text = e.target.value; drawGrid(); };
  },
  async cart() {
    products = await api('/api/products');
    const items = Object.entries(cart).map(([id, qty]) => ({ p: products.find(p => p.id == id), qty })).filter(i => i.p);
    cart = Object.fromEntries(items.map(i => [i.p.id, i.qty])); saveCart();
    if (!items.length) return app.innerHTML = '<div class="card"><p>កន្ត្រកទទេ។</p><a class="btn" href="#/">ទៅមើលទំនិញ</a></div>';
    const total = items.reduce((s, i) => s + i.p.price_cents * i.qty, 0);
    app.innerHTML = `<h2>កន្ត្រកទំនិញ</h2><div class="card">${items.map(i => `<div class="row"><span>${esc(i.p.icon)} ${esc(i.p.name)}<br><span class="muted">${money(i.p.price_cents)}</span></span>
      <span><input type="number" min="0" max="${Math.min(99, i.p.stock)}" value="${i.qty}" data-qty="${i.p.id}" aria-label="ចំនួន"></span></div>`).join('')}
      <div class="row"><b>សរុប</b><span class="price">${money(total)}</span></div></div>` + (user
      ? `<form class="box card" id="checkout"><b>ព័ត៌មានដឹកជញ្ជូន</b><input name="phone" placeholder="លេខទូរស័ព្ទ" required>
         <textarea name="address" rows="3" placeholder="អាសយដ្ឋាន" required></textarea><button>បញ្ជាទិញ ហើយបង់តាមធនាគារ</button></form>`
      : '<p><a class="btn" href="#/login">ចូលគណនីដើម្បីបញ្ជាទិញ</a></p>');
  },
  async login() { authForm(false); },
  async register() { authForm(true); },
  async logout() { await api('/api/logout', 'POST'); user = null; nav(); location.hash = '#/'; },
  async orders() {
    if (!user) return location.hash = '#/login';
    const { bank, orders } = await api('/api/orders');
    const bankBox = o => `<div class="bank"><b>សូមផ្ទេរប្រាក់ចំនួន ${money(o.total_cents)}</b><br>` + (bank.account_number
      ? `ធនាគារ៖ ${esc(bank.name)}<br>ឈ្មោះគណនី៖ ${esc(bank.account_name)}<br>លេខគណនី៖ <b>${esc(bank.account_number)}</b><br>កំណត់ចំណាំ៖ Order #${o.id}`
      : '⚠️ ហាងមិនទាន់ដាក់លេខគណនីទេ សូមកុំផ្ទេរប្រាក់ ហើយទាក់ទងហាង') + '</div>';
    app.innerHTML = '<h2>ការបញ្ជាទិញរបស់ខ្ញុំ</h2><div class="stack">' + (orders.map(o => `<div class="card">
      <div class="row"><b>Order #${o.id}</b><span class="badge">${STATUS[o.status]}</span></div>
      ${o.items.map(i => `<div>${esc(i.name)} × ${i.qty}</div>`).join('')}<div class="price">${money(o.total_cents)}</div>
      ${['awaiting_payment', 'rejected', 'checking'].includes(o.status) ? bankBox(o) +
        `<form data-slip="${o.id}"><label>ផ្ញើរូបវិក្កយបត្រផ្ទេរប្រាក់ (JPG/PNG ≤ 3MB)<input type="file" name="slip" accept="image/jpeg,image/png,image/webp" required></label> <button>${o.has_slip ? 'ផ្ញើម្ដងទៀត' : 'ផ្ញើ'}</button></form>` : ''}
      </div>`).join('') || '<div class="card">មិនទាន់មានការបញ្ជាទិញ</div>') + '</div>';
  },
  async admin() {
    if (!user?.is_admin) return location.hash = '#/';
    const [orders, list] = await Promise.all([api('/api/admin/orders'), api('/api/products')]);
    products = list;
    const form = p => `<form class="fields" data-product="${p.id || ''}">
      <input name="name" placeholder="ឈ្មោះទំនិញ" value="${esc(p.name)}" required>
      <input name="category" placeholder="ប្រភេទ" value="${esc(p.category)}" required>
      <input name="price" type="number" step="0.01" min="0.01" placeholder="តម្លៃ $" value="${p.price_cents ? p.price_cents / 100 : ''}" required>
      <input name="stock" type="number" min="0" placeholder="ស្តុក" value="${p.stock ?? ''}" required>
      <input name="icon" placeholder="Emoji" value="${esc(p.icon)}">
      <input name="image_url" placeholder="URL រូបភាព (ស្រេចចិត្ត)" value="${esc(p.image_url)}">
      <label class="upload">${p.image_url ? `<img src="${esc(p.image_url)}" alt="">` : ''}📷 ប្តូររូប<input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>
      <button>${p.id ? 'រក្សាទុក' : 'បន្ថែម'}</button>${p.id ? `<button type="button" class="ghost" data-del="${p.id}">លុប</button>` : ''}</form>`;
    app.innerHTML = `<h2>ការបញ្ជាទិញ</h2><div class="stack">${orders.map(o => `<div class="card">
      <div class="row"><b>#${o.id} · ${esc(o.name)} (${esc(o.email)})</b><span class="badge">${STATUS[o.status]}</span></div>
      <div>${o.items.map(i => `${esc(i.name)} × ${i.qty}`).join(', ')}</div><div class="price">${money(o.total_cents)}</div>
      <div class="muted">${esc(o.phone)} · ${esc(o.address)}</div>
      ${o.has_slip ? `<p><a href="/api/admin/orders/${o.id}/slip" target="_blank">🧾 មើលរូបវិក្កយបត្រ</a></p>` : ''}
      ${o.status === 'cancelled' ? '' : [['paid', 'បានទទួលប្រាក់'], ['rejected', 'បដិសេធ'], ['shipped', 'បានដឹក'], ['cancelled', 'លុបចោល']].map(([s, l]) => `<button class="ghost" data-status="${s}" data-id="${o.id}">${l}</button> `).join('')}
      </div>`).join('') || '<div class="card">មិនទាន់មាន</div>'}</div>
      <h2>បន្ថែមទំនិញ</h2><div class="card">${form({})}</div>
      <h2>កែទំនិញ</h2><div class="stack">${list.map(p => `<div class="card">${form(p)}</div>`).join('')}</div>`;
  }
};

function authForm(isNew) {
  app.innerHTML = `<form class="box card" id="auth" data-new="${isNew ? 1 : ''}"><h2>${isNew ? 'ចុះឈ្មោះ' : 'ចូលគណនី'}</h2>
    ${isNew ? '<input name="name" placeholder="ឈ្មោះ" autocomplete="name" required>' : ''}
    <input name="email" type="email" placeholder="អ៊ីមែល" autocomplete="email" required>
    <input name="password" type="password" placeholder="ពាក្យសម្ងាត់" ${isNew ? 'minlength="8" autocomplete="new-password"' : 'autocomplete="current-password"'} required>
    <button>${isNew ? 'ចុះឈ្មោះ' : 'ចូល'}</button><a href="#/${isNew ? 'login' : 'register'}">${isNew ? 'មានគណនីហើយ? ចូល' : 'មិនទាន់មានគណនី? ចុះឈ្មោះ'}</a></form>`;
}

async function render() {
  const name = location.hash.slice(2) || 'home';
  try { await (views[name] || views.home)(); } catch (e) { toast(e.message); }
}

document.addEventListener('click', async e => {
  const d = e.target.dataset;
  try {
    if (d.add) {
      const p = products.find(p => p.id == d.add);
      if ((cart[d.add] || 0) >= Math.min(99, p.stock)) return toast('លើសចំនួនក្នុងស្តុក');
      cart[d.add] = (cart[d.add] || 0) + 1; saveCart(); toast('បានដាក់ក្នុងកន្ត្រក');
    }
    if (d.cat !== undefined) { filter.cat = d.cat; render(); }
    if (d.status) {
      if (d.status === 'cancelled' && !confirm('លុបចោលការបញ្ជាទិញនេះ?')) return;
      await api(`/api/admin/orders/${d.id}/status`, 'POST', { status: d.status }); render();
    }
    if (d.del && confirm('លុបទំនិញនេះ?')) { await api('/api/admin/products/' + d.del, 'DELETE'); render(); }
  } catch (err) { toast(err.message); }
});
document.addEventListener('change', e => {
  const id = e.target.dataset.qty;
  if (!id) return;
  const n = Math.max(0, Math.min(Number(e.target.max), Math.floor(Number(e.target.value) || 0)));
  if (n) cart[id] = n; else delete cart[id];
  saveCart(); render();
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, data = Object.fromEntries(new FormData(f));
  try {
    if (f.id === 'auth') {
      user = (await api(f.dataset.new ? '/api/register' : '/api/login', 'POST', data)).user;
      nav(); location.hash = Object.keys(cart).length ? '#/cart' : '#/';
    } else if (f.id === 'checkout') {
      f.querySelector('button').disabled = true;
      await api('/api/orders', 'POST', { ...data, items: Object.entries(cart).map(([id, qty]) => ({ id: +id, qty })) });
      cart = {}; saveCart(); location.hash = '#/orders';
    } else if (f.dataset.slip) {
      await api(`/api/orders/${f.dataset.slip}/slip`, 'POST', new FormData(f));
      toast('បានផ្ញើរួចរាល់'); render();
    } else if (f.dataset.product !== undefined) {
      const id = f.dataset.product;
      const file = f.elements.image.files[0];
      if (file && file.size > 3 * 1024 * 1024) return toast('រូបធំពេក (មិនលើស 3MB)');
      delete data.image;
      const saved = await api('/api/admin/products' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', data);
      f.dataset.product = id || saved.id;
      if (file) {
        const fd = new FormData(); fd.append('image', file);
        await api(`/api/admin/products/${id || saved.id}/image`, 'POST', fd);
      }
      toast('បានរក្សាទុក'); render();
    }
  } catch (err) { toast(err.message); const b = f.querySelector('button'); if (b) b.disabled = false; }
});
window.addEventListener('hashchange', render);
(async () => { try { user = (await api('/api/me')).user; } catch {} nav(); render(); })();
