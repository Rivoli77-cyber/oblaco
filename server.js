const path = require('path');
const express = require('express');
const Database = require('better-sqlite3');
const { randomUUID } = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const db = new Database(path.join(__dirname, 'data.db'));

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const statusMap = {
  awaiting: 'Ожидание хранения',
  stored: 'Хранится',
  return_requested: 'Возврат',
  issued: 'Выдан',
  utilized: 'Утилизирован'
};

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      phone TEXT UNIQUE NOT NULL,
      access_link TEXT UNIQUE NOT NULL,
      blocked INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS warehouses (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      hours TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      phone TEXT NOT NULL,
      months INTEGER NOT NULL,
      total INTEGER NOT NULL,
      logistics_type TEXT NOT NULL,
      logistics_price INTEGER DEFAULT 0,
      logistics_address TEXT,
      floor_extra INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY(client_id) REFERENCES clients(id)
    );

    CREATE TABLE IF NOT EXISTS boxes (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      client_phone TEXT NOT NULL,
      sn TEXT UNIQUE NOT NULL,
      type TEXT NOT NULL,
      owner_phone TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL,
      returnable INTEGER DEFAULT 1,
      image_url TEXT,
      warehouse_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY(order_id) REFERENCES orders(id),
      FOREIGN KEY(warehouse_id) REFERENCES warehouses(id)
    );

    CREATE TABLE IF NOT EXISTS checklists (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      phone TEXT NOT NULL,
      details_json TEXT NOT NULL,
      total INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(order_id) REFERENCES orders(id)
    );

    CREATE TABLE IF NOT EXISTS requests (
      id TEXT PRIMARY KEY,
      box_sn TEXT,
      phone TEXT NOT NULL,
      type TEXT NOT NULL,
      payload TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const warehouseCount = db.prepare('SELECT COUNT(*) as count FROM warehouses').get().count;
  if (!warehouseCount) {
    db.prepare(
      'INSERT INTO warehouses (id, name, address, hours) VALUES (?, ?, ?, ?)'
    ).run(randomUUID(), 'Склад #1', '2-ой Грайвороновский пр-д 4стр2', 'Ежедневно 09:00-21:00');
  }
}

function generateSN() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let suffix = '';
  for (let i = 0; i < 7; i += 1) suffix += chars[Math.floor(Math.random() * chars.length)];
  return `BOX-${suffix}`;
}

function getOrCreateClient(phone) {
  let client = db.prepare('SELECT * FROM clients WHERE phone = ?').get(phone);
  if (client) return client;

  const id = randomUUID();
  const accessToken = randomUUID();
  const accessLink = `/client/${accessToken}`;
  db.prepare(
    'INSERT INTO clients (id, phone, access_link, created_at) VALUES (?, ?, ?, ?)' 
  ).run(id, phone, accessLink, new Date().toISOString());
  client = db.prepare('SELECT * FROM clients WHERE id = ?').get(id);
  return client;
}

app.get('/api/warehouses', (req, res) => {
  const warehouses = db.prepare('SELECT * FROM warehouses ORDER BY name').all();
  res.json(warehouses);
});

app.post('/api/restore-link', (req, res) => {
  const { phone } = req.body;
  if (!phone) return res.status(400).json({ message: 'Телефон обязателен' });
  db.prepare(
    'INSERT INTO requests (id, phone, type, status, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(randomUUID(), phone, 'restore_link', 'new', new Date().toISOString());
  res.json({ ok: true, message: 'Запрос отправлен администратору' });
});

app.get('/api/box/:sn', (req, res) => {
  const box = db.prepare('SELECT * FROM boxes WHERE sn = ?').get(req.params.sn.trim());
  if (!box) return res.status(404).json({ message: 'Такой номер не найден' });
  res.json({ ...box, statusLabel: statusMap[box.status] || box.status });
});

app.post('/api/box/:sn/action', (req, res) => {
  const { action } = req.body;
  const box = db.prepare('SELECT * FROM boxes WHERE sn = ?').get(req.params.sn.trim());
  if (!box) return res.status(404).json({ message: 'Короб не найден' });
  if (box.status !== 'stored') return res.status(400).json({ message: 'Действие возможно только для статуса "Хранится"' });

  if (action === 'return') {
    db.prepare('UPDATE boxes SET status = ? WHERE sn = ?').run('return_requested', box.sn);
  } else if (action === 'hour_issue') {
    db.prepare('UPDATE boxes SET status = ? WHERE sn = ?').run('issued', box.sn);
  } else if (action === 'utilize') {
    db.prepare('UPDATE boxes SET status = ? WHERE sn = ?').run('utilized', box.sn);
  } else {
    return res.status(400).json({ message: 'Неизвестное действие' });
  }

  db.prepare('INSERT INTO requests (id, box_sn, phone, type, status, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), box.sn, box.owner_phone, action, 'new', new Date().toISOString());

  const updated = db.prepare('SELECT * FROM boxes WHERE sn = ?').get(box.sn);
  res.json({ ok: true, box: { ...updated, statusLabel: statusMap[updated.status] || updated.status } });
});

app.post('/api/order', (req, res) => {
  const payload = req.body;
  if (!payload.phone) return res.status(400).json({ message: 'Телефон обязателен' });

  const client = getOrCreateClient(payload.phone);
  const orderId = randomUUID();
  const now = new Date();
  const createdAt = now.toISOString();
  const months = Number(payload.months) || 11;

  db.prepare(
    `INSERT INTO orders (id, client_id, phone, months, total, logistics_type, logistics_price, logistics_address, floor_extra, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    orderId,
    client.id,
    payload.phone,
    months,
    payload.total,
    payload.logisticsType,
    payload.logisticsPrice,
    payload.logisticsAddress || null,
    payload.floorExtra || 0,
    createdAt
  );

  const defaultWarehouse = db.prepare('SELECT id FROM warehouses LIMIT 1').get();
  const boxes = [];
  payload.boxes.forEach((boxGroup) => {
    for (let i = 0; i < boxGroup.count; i += 1) {
      let sn = generateSN();
      while (db.prepare('SELECT sn FROM boxes WHERE sn = ?').get(sn)) sn = generateSN();
      const startDate = now.toISOString().slice(0, 10);
      const end = new Date(now);
      end.setMonth(end.getMonth() + months);
      const endDate = end.toISOString().slice(0, 10);
      const box = {
        id: randomUUID(),
        order_id: orderId,
        client_phone: payload.phone,
        sn,
        type: boxGroup.type,
        owner_phone: payload.phone,
        start_date: startDate,
        end_date: endDate,
        status: 'awaiting',
        returnable: boxGroup.type === 'eco' ? 0 : 1,
        warehouse_id: defaultWarehouse?.id || null,
        created_at: createdAt
      };
      db.prepare(
        `INSERT INTO boxes (id, order_id, client_phone, sn, type, owner_phone, start_date, end_date, status, returnable, warehouse_id, created_at)
         VALUES (@id, @order_id, @client_phone, @sn, @type, @owner_phone, @start_date, @end_date, @status, @returnable, @warehouse_id, @created_at)`
      ).run(box);
      boxes.push(box);
    }
  });

  db.prepare('INSERT INTO checklists (id, order_id, phone, details_json, total, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), orderId, payload.phone, JSON.stringify(payload.breakdown), payload.total, 'К оплате', createdAt);

  res.json({
    ok: true,
    orderId,
    accessLink: client.access_link,
    boxes,
    checklist: payload.breakdown,
    total: payload.total
  });
});

app.get('/api/client/:token', (req, res) => {
  const accessLink = `/client/${req.params.token}`;
  const client = db.prepare('SELECT * FROM clients WHERE access_link = ?').get(accessLink);
  if (!client) return res.status(404).json({ message: 'Клиент не найден' });
  const boxes = db.prepare('SELECT * FROM boxes WHERE owner_phone = ? ORDER BY created_at DESC').all(client.phone)
    .map((box) => ({ ...box, statusLabel: statusMap[box.status] || box.status }));
  res.json({ client, boxes });
});

app.get('/client/:token', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'client.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('/api/admin/overview', (req, res) => {
  const boxes = db.prepare('SELECT * FROM boxes ORDER BY created_at DESC').all();
  const checklists = db.prepare('SELECT * FROM checklists ORDER BY created_at DESC').all();
  const clients = db.prepare('SELECT * FROM clients ORDER BY created_at DESC').all();
  const requests = db.prepare('SELECT * FROM requests ORDER BY created_at DESC').all();
  res.json({ boxes, checklists, clients, requests, statuses: statusMap });
});

app.post('/api/admin/box/:sn/status', (req, res) => {
  const { status } = req.body;
  if (!Object.keys(statusMap).includes(status)) return res.status(400).json({ message: 'Недопустимый статус' });
  db.prepare('UPDATE boxes SET status = ? WHERE sn = ?').run(status, req.params.sn);
  res.json({ ok: true });
});

app.post('/api/admin/warehouses', (req, res) => {
  const { name, address, hours } = req.body;
  if (!name || !address || !hours) return res.status(400).json({ message: 'Заполните все поля склада' });
  db.prepare('INSERT INTO warehouses (id, name, address, hours) VALUES (?, ?, ?, ?)')
    .run(randomUUID(), name, address, hours);
  res.json({ ok: true });
});

app.get('/api/export.xml', (req, res) => {
  const users = db.prepare('SELECT * FROM clients').all();
  const boxes = db.prepare('SELECT * FROM boxes').all();
  const invoices = db.prepare('SELECT * FROM checklists').all();

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<storage_export version="1.0" generated="${new Date().toISOString()}">
  <users>
    ${users.map((u) => `<user id="${u.id}" phone="${u.phone}" role="client" blocked="${u.blocked ? 'true' : 'false'}" created_at="${u.created_at.slice(0,10)}" link="${u.access_link}"/>`).join('\n    ')}
  </users>
  <boxes>
    ${boxes.map((b) => `<box id="${b.id}" sn="${b.sn}" type="${b.type}" owner_phone="${b.owner_phone}" status="${b.status}" start_date="${b.start_date}" end_date="${b.end_date}"/>`).join('\n    ')}
  </boxes>
  <invoices>
    ${invoices.map((inv) => `<invoice id="${inv.id}" user_phone="${inv.phone}" status="${inv.status}" total_amount="${inv.total}" created_at="${inv.created_at}"/>`).join('\n    ')}
  </invoices>
</storage_export>`;

  res.setHeader('Content-Type', 'application/xml; charset=UTF-8');
  res.send(xml);
});

initDb();
app.listen(PORT, () => {
  console.log(`Облако-BOX running on http://localhost:${PORT}`);
});
