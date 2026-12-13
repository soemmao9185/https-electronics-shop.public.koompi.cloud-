const express = require('express');
const session = require('express-session');
const PgStore = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');
const path = require('path');

const { DATABASE_URL, SESSION_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, PORT = 3000 } = process.env;
if (!DATABASE_URL || !SESSION_SECRET) {
  console.error('DATABASE_URL and SESSION_SECRET are required');
  process.exit(1);
}
const bank = {
  name: process.env.BANK_NAME || '',
  account_name: process.env.BANK_ACCOUNT_NAME || '',
  account_number: process.env.BANK_ACCOUNT_NUMBER || ''
};
const pool = new Pool({ connectionString: DATABASE_URL });
const app = express();
app.set('trust proxy', 1);

const h = fn => (req, res, next) => fn(req, res, next).catch(next);
const q = async (sql, params) => (await pool.query(sql, params)).rows;
const fail = (res, msg, code = 400) => res.status(code).json({ error: msg });

async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL, is_admin BOOLEAN NOT NULL DEFAULT false);
    CREATE TABLE IF NOT EXISTS products(id SERIAL PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
      price_cents INT NOT NULL, stock INT NOT NULL DEFAULT 0, icon TEXT NOT NULL DEFAULT '📦',
      image_url TEXT NOT NULL DEFAULT '', active BOOLEAN NOT NULL DEFAULT true);
    CREATE TABLE IF NOT EXISTS orders(id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id),
      items JSONB NOT NULL, total_cents INT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'awaiting_payment', slip BYTEA, slip_type TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS product_images(product_id INT PRIMARY KEY REFERENCES products(id),
      data BYTEA NOT NULL, type TEXT NOT NULL);`);
  const [{ count }] = await q('SELECT count(*)::int AS count FROM products');
  if (!count) {
    const seed = [
      ['ទូរស័ព្ទស្មាតហ្វូន 128GB', 'ទូរស័ព្ទ', 19900, 15, '📱'],
      ['កុំព្យូទ័រយួរដៃ 14 អ៊ីញ', 'កុំព្យូទ័រ', 45900, 8, '💻'],
      ['ទូរទស្សន៍ Smart TV 43 អ៊ីញ', 'ទូរទស្សន៍', 23900, 6, '📺'],
      ['កាស Bluetooth', 'គ្រឿងបន្លាស់', 2500, 40, '🎧'],
      ['នាឡិកាឆ្លាតវៃ', 'គ្រឿងបន្លាស់', 3900, 25, '⌚'],
      ['កាមេរ៉ាសុវត្ថិភាព Wi-Fi', 'កាមេរ៉ា', 2900, 20, '📷'],
      ['ថ្មបម្រុង 20000mAh', 'គ្រឿងបន្លាស់', 1800, 50, '🔋'],
      ['ឧបករណ៍បំពងសំឡេង', 'សំឡេង', 3200, 18, '🔊']
    ];
    for (const p of seed)
      await pool.query('INSERT INTO products(name,category,price_cents,stock,icon) VALUES($1,$2,$3,$4,$5)', p);
  }
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    await pool.query(
      `INSERT INTO users(name,email,password,is_admin) VALUES('Admin',$1,$2,true)
       ON CONFLICT(email) DO NOTHING`,
      [ADMIN_EMAIL.toLowerCase(), await bcrypt.hash(ADMIN_PASSWORD, 10)]);
  }
}

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  next();
});
app.use(express.json({ limit: '50kb' }));
app.use(session({
  store: new PgStore({ pool, createTableIfMissing: true }),
  secret: SESSION_SECRET, resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: 'auto', maxAge: 7 * 864e5 }
}));
app.use(express.static(path.join(__dirname, 'public')));

const auth = (req, res, next) => req.session.user ? next() : fail(res, 'សូមចូលគណនីជាមុន', 401);
const admin = (req, res, next) => req.session.user?.is_admin ? next() : fail(res, 'គ្មានសិទ្ធិ', 403);
const limiter = rateLimit({ windowMs: 15 * 60e3, limit: 30, message: { error: 'ព្យាយាមច្រើនពេក សូមរង់ចាំបន្តិច' } });

const login = (req, u) => new Promise((ok, no) => req.session.regenerate(e => {
  if (e) return no(e);
  req.session.user = { id: u.id, name: u.name, email: u.email, is_admin: u.is_admin };
  ok(req.session.user);
}));

app.get('/api/me', (req, res) => res.json({ user: req.session.user || null }));
app.post('/api/register', limiter, h(async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 80);
  const email = String(req.body.email || '').trim().toLowerCase().slice(0, 120);
  const password = String(req.body.password || '');
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return fail(res, 'សូមបំពេញឈ្មោះ និងអ៊ីមែលឱ្យត្រឹមត្រូវ');
  if (password.length < 8) return fail(res, 'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៨ តួ');
  const [u] = await q('INSERT INTO users(name,email,password) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING *',
    [name, email, await bcrypt.hash(password, 10)]);
  if (!u) return fail(res, 'អ៊ីមែលនេះបានចុះឈ្មោះរួចហើយ');
  res.json({ user: await login(req, u) });
}));
app.post('/api/login', limiter, h(async (req, res) => {
  const [u] = await q('SELECT * FROM users WHERE email=$1', [String(req.body.email || '').trim().toLowerCase()]);
  if (!u || !await bcrypt.compare(String(req.body.password || ''), u.password))
    return fail(res, 'អ៊ីមែល ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវ', 401);
  res.json({ user: await login(req, u) });
}));
app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));

app.get('/api/products', h(async (req, res) =>
  res.json(await q('SELECT id,name,category,price_cents,stock,icon,image_url FROM products WHERE active ORDER BY id'))));

app.post('/api/orders', auth, h(async (req, res) => {
  const phone = String(req.body.phone || '').trim().slice(0, 30);
  const address = String(req.body.address || '').trim().slice(0, 300);
  const wanted = new Map();
  for (const i of Array.isArray(req.body.items) ? req.body.items : []) {
    const id = Number(i?.id), qty = Number(i?.qty);
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1 || qty > 99) return fail(res, 'ចំនួនទំនិញមិនត្រឹមត្រូវ');
    wanted.set(id, (wanted.get(id) || 0) + qty);
  }
  if (!wanted.size || !phone || !address) return fail(res, 'សូមជ្រើសទំនិញ ហើយបំពេញលេខទូរស័ព្ទ និងអាសយដ្ឋាន');
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const items = [];
    let total = 0;
    for (const [id, qty] of [...wanted].sort((a, b) => a[0] - b[0])) {
      const { rows: [p] } = await c.query(
        'UPDATE products SET stock=stock-$2 WHERE id=$1 AND active AND stock>=$2 RETURNING id,name,price_cents', [id, qty]);
      if (!p) { await c.query('ROLLBACK'); return fail(res, 'ទំនិញខ្លះអស់ស្តុក ឬមិនគ្រប់ចំនួន'); }
      items.push({ ...p, qty });
      total += p.price_cents * qty;
    }
    const { rows: [o] } = await c.query(
      'INSERT INTO orders(user_id,items,total_cents,phone,address) VALUES($1,$2,$3,$4,$5) RETURNING id',
      [req.session.user.id, JSON.stringify(items), total, phone, address]);
    await c.query('COMMIT');
    res.json({ id: o.id });
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally { c.release(); }
}));

const ORDER_COLS = 'o.id,o.items,o.total_cents,o.phone,o.address,o.status,o.created_at,(o.slip IS NOT NULL) AS has_slip';
app.get('/api/orders', auth, h(async (req, res) => res.json({
  bank, orders: await q(`SELECT ${ORDER_COLS} FROM orders o WHERE user_id=$1 ORDER BY o.id DESC`, [req.session.user.id])
})));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } });
const imageType = b => {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
};
const csrf = (req, res, next) => req.get('X-Requested-With') === 'shop' ? next() : fail(res, 'Bad request', 403);
app.post('/api/orders/:id/slip', auth, csrf, upload.single('slip'), h(async (req, res) => {
  const type = req.file && imageType(req.file.buffer);
  if (!type) return fail(res, 'សូមបញ្ចូលរូបភាព JPG, PNG ឬ WEBP (មិនលើស 3MB)');
  const rows = await q(
    `UPDATE orders SET slip=$1,slip_type=$2,status='checking' WHERE id=$3 AND user_id=$4
     AND status IN ('awaiting_payment','checking','rejected') RETURNING id`,
    [req.file.buffer, type, Number(req.params.id) || 0, req.session.user.id]);
  rows.length ? res.json({ ok: true }) : fail(res, 'រកមិនឃើញការបញ្ជាទិញ', 404);
}));

app.get('/api/admin/orders', admin, h(async (req, res) => res.json(
  await q(`SELECT ${ORDER_COLS},u.name,u.email FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC LIMIT 200`))));
app.get('/api/admin/orders/:id/slip', admin, h(async (req, res) => {
  const [o] = await q('SELECT slip,slip_type FROM orders WHERE id=$1', [Number(req.params.id) || 0]);
  o?.slip ? res.type(o.slip_type).set('Cache-Control', 'private, no-store').send(o.slip) : fail(res, 'Not found', 404);
}));
app.post('/api/admin/orders/:id/status', admin, h(async (req, res) => {
  const status = req.body.status;
  if (!['paid', 'rejected', 'shipped', 'cancelled'].includes(status)) return fail(res, 'Bad status');
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const { rows: [o] } = await c.query('SELECT items,status FROM orders WHERE id=$1 FOR UPDATE', [Number(req.params.id) || 0]);
    if (!o || o.status === 'cancelled') { await c.query('ROLLBACK'); return fail(res, 'មិនអាចកែបានទេ'); }
    if (status === 'cancelled')
      for (const i of o.items) await c.query('UPDATE products SET stock=stock+$2 WHERE id=$1', [i.id, i.qty]);
    await c.query('UPDATE orders SET status=$1 WHERE id=$2', [status, Number(req.params.id)]);
    await c.query('COMMIT');
    res.json({ ok: true });
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally { c.release(); }
}));

const product = b => {
  const p = [String(b.name || '').trim().slice(0, 120), String(b.category || '').trim().slice(0, 60),
    Math.round(Number(b.price) * 100), Number(b.stock), String(b.icon || '📦').slice(0, 8),
    /^(https:\/\/|\/images\/)/.test(b.image_url || '') ? String(b.image_url).slice(0, 500) : ''];
  return p[0] && p[1] && p[2] > 0 && p[2] < 1e9 && Number.isInteger(p[3]) && p[3] >= 0 && p[3] < 1e6 ? p : null;
};
app.post('/api/admin/products', admin, h(async (req, res) => {
  const p = product(req.body);
  if (!p) return fail(res, 'ព័ត៌មានទំនិញមិនត្រឹមត្រូវ');
  const [n] = await q('INSERT INTO products(name,category,price_cents,stock,icon,image_url) VALUES($1,$2,$3,$4,$5,$6) RETURNING id', p);
  res.json({ ok: true, id: n.id });
}));
app.put('/api/admin/products/:id', admin, h(async (req, res) => {
  const p = product(req.body);
  if (!p) return fail(res, 'ព័ត៌មានទំនិញមិនត្រឹមត្រូវ');
  await q('UPDATE products SET name=$1,category=$2,price_cents=$3,stock=$4,icon=$5,image_url=$6 WHERE id=$7',
    [...p, Number(req.params.id) || 0]);
  res.json({ ok: true });
}));
app.post('/api/admin/products/:id/image', admin, csrf, upload.single('image'), h(async (req, res) => {
  const type = req.file && imageType(req.file.buffer);
  if (!type) return fail(res, 'សូមបញ្ចូលរូបភាព JPG, PNG ឬ WEBP (មិនលើស 3MB)');
  const id = Number(req.params.id) || 0;
  if (!(await q('SELECT 1 FROM products WHERE id=$1', [id])).length) return fail(res, 'រកមិនឃើញទំនិញ', 404);
  await q(`INSERT INTO product_images(product_id,data,type) VALUES($1,$2,$3)
    ON CONFLICT(product_id) DO UPDATE SET data=$2,type=$3`, [id, req.file.buffer, type]);
  await q('UPDATE products SET image_url=$2 WHERE id=$1', [id, `/images/${id}?v=${Date.now()}`]);
  res.json({ ok: true });
}));
app.get('/images/:id', h(async (req, res) => {
  const [i] = await q('SELECT data,type FROM product_images WHERE product_id=$1', [Number(req.params.id) || 0]);
  i ? res.type(i.type).set('Cache-Control', 'public, max-age=31536000, immutable').send(i.data) : fail(res, 'Not found', 404);
}));
app.delete('/api/admin/products/:id', admin, h(async (req, res) => {
  await q('UPDATE products SET active=false WHERE id=$1', [Number(req.params.id) || 0]);
  res.json({ ok: true });
}));

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) return fail(res, 'ឯកសារធំពេក (មិនលើស 3MB)');
  console.error(err);
  fail(res, 'មានបញ្ហាលើ server', 500);
});

init().then(() => app.listen(PORT, '0.0.0.0', () => console.log('Shop running on ' + PORT)))
  .catch(e => { console.error(e); process.exit(1); });
