const $ = (s) => document.querySelector(s);
const appState = {
  months: 11,
  logistics: 'pickup',
  warehouses: []
};

function rub(v) { return `${Math.ceil(v)} ₽`; }
function parseNum(elId) { return Number($(elId)?.value || 0); }
function showModal(html) {
  const modal = $('#modal');
  const content = $('#modalContent');
  content.innerHTML = `${html}<div style="margin-top:12px"><button onclick="document.getElementById('modal').classList.add('hidden')">Закрыть</button></div>`;
  modal.classList.remove('hidden');
}
function closeModalOnBg() {
  const m = $('#modal');
  if (!m) return;
  m.addEventListener('click', (e) => { if (e.target.id === 'modal') m.classList.add('hidden'); });
}
function normalizePhone(value) {
  const nums = (value || '').replace(/\D/g, '').slice(-10);
  const parts = [nums.slice(0, 3), nums.slice(3, 6), nums.slice(6, 8), nums.slice(8, 10)];
  let r = '+7';
  if (parts[0]) r += ` (${parts[0]}`;
  if (parts[0]?.length === 3) r += ')';
  if (parts[1]) r += ` ${parts[1]}`;
  if (parts[2]) r += `-${parts[2]}`;
  if (parts[3]) r += `-${parts[3]}`;
  return r;
}
function wirePhoneMask(input) {
  if (!input) return;
  input.addEventListener('input', () => { input.value = normalizePhone(input.value); });
}

function calculate() {
  const months = appState.months;
  const discount = months >= 11 ? 0.8 : 1;

  const cardQty = parseNum('#cardQty');
  const plasticQty = parseNum('#plasticQty');
  const ecoQty = parseNum('#ecoQty');
  const customQty = parseNum('#customQty');

  const l = parseNum('#customL');
  const w = parseNum('#customW');
  const h = parseNum('#customH');

  const customVolume = l && w && h ? Math.max((l * w * h) / 1_000_000, 0.5) : 0;
  const customPriceMonth = Math.ceil(customVolume * 890 * discount);

  const cardMonth = Math.ceil(69 * discount);
  const plasticMonth = Math.ceil(225 * discount);

  const baseCard = cardQty * cardMonth * months;
  const basePlastic = plasticQty * plasticMonth * months;
  const baseCustom = customQty * customPriceMonth * months;
  const baseEco = ecoQty * 265;

  const allBoxes = cardQty + plasticQty + customQty + ecoQty;
  const addonsPerBox = ($('#invSvc')?.checked ? 150 : 0) + ($('#sealSvc')?.checked ? 50 : 0) + ($('#insSvc')?.checked ? 150 : 0);
  const addons = allBoxes * addonsPerBox;

  const borderCompany = $('#borderMode')?.value === 'company';
  const borderTargetCount = cardQty + ecoQty;
  const borderTotal = borderCompany ? borderTargetCount * 100 : 0;

  const floor = Number($('#floor')?.value || 1);
  const floorExtra = floor > 3 ? (floor - 3) * 20 * allBoxes : 0;
  const logistics = appState.logistics === 'delivery' ? 990 : 0;

  const total = baseCard + basePlastic + baseCustom + baseEco + addons + borderTotal + floorExtra + logistics;

  const lines = [
    `Картон: ${cardQty} × ${cardMonth} × ${months} = ${rub(baseCard)}`,
    `Пластик: ${plasticQty} × ${plasticMonth} × ${months} = ${rub(basePlastic)}`,
    `Свой короб: ${customQty} × ${customPriceMonth} × ${months} = ${rub(baseCustom)}`,
    `ЭКО-BOX: ${ecoQty} × 265 = ${rub(baseEco)}`,
    `Доп. услуги: ${rub(addons)}`,
    `Бордер: ${rub(borderTotal)}`,
    `Логистика: ${rub(logistics)}`,
    `Надбавка за этаж: ${rub(floorExtra)}`
  ];

  return {
    months, total, lines, floorExtra,
    logisticsPrice: logistics,
    breakdown: {
      cardQty, plasticQty, customQty, ecoQty, customPriceMonth,
      addons, borderTotal, logistics, floorExtra, months
    }
  };
}

function renderSummary() {
  const s = calculate();
  $('#summaryLines').innerHTML = s.lines.map((x) => `<div>${x}</div>`).join('');
  $('#totalPrice').textContent = rub(s.total);
}

async function loadWarehouses() {
  if (!$('#warehouseSelect')) return;
  const data = await fetch('/api/warehouses').then((r) => r.json());
  appState.warehouses = data;
  $('#warehouseSelect').innerHTML = data.map((w) => `<option value="${w.id}">${w.name}: ${w.address} (${w.hours})</option>`).join('');
}

function initHomePage() {
  if (!$('#months')) return;
  closeModalOnBg();

  $('#months').addEventListener('input', () => {
    appState.months = Number($('#months').value);
    $('#monthsValue').textContent = String(appState.months);
    renderSummary();
  });

  document.querySelectorAll('.quick-btns button').forEach((btn) => btn.addEventListener('click', () => {
    appState.months = Number(btn.dataset.m);
    $('#months').value = btn.dataset.m;
    $('#monthsValue').textContent = btn.dataset.m;
    renderSummary();
  }));

  ['#cardQty','#plasticQty','#ecoQty','#customL','#customW','#customH','#customQty','#invSvc','#sealSvc','#insSvc','#borderMode','#floor','#selfDown']
    .forEach((id) => $(id)?.addEventListener('input', renderSummary));

  $('#pickupBtn').addEventListener('click', () => {
    appState.logistics = 'pickup';
    $('#pickupBtn').classList.add('active');
    $('#deliveryBtn').classList.remove('active');
    $('#pickupBlock').classList.remove('hidden');
    $('#deliveryBlock').classList.add('hidden');
    renderSummary();
  });

  $('#deliveryBtn').addEventListener('click', () => {
    appState.logistics = 'delivery';
    $('#deliveryBtn').classList.add('active');
    $('#pickupBtn').classList.remove('active');
    $('#deliveryBlock').classList.remove('hidden');
    $('#pickupBlock').classList.add('hidden');
    renderSummary();
  });

  $('#borderMode').addEventListener('change', () => {
    $('#borderDescription').textContent = $('#borderMode').value === 'company'
      ? 'Это коробки компании, после срока хранения коробки остаются у вас.'
      : 'У меня есть свои коробки размером 60х40х40см.';
    renderSummary();
  });

  wirePhoneMask($('#phone'));
  wirePhoneMask($('#deliveryPhone'));

  const floorSelect = $('#floor');
  for (let i = 1; i <= 25; i += 1) {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = `${i} этаж`;
    floorSelect.appendChild(o);
  }
  $('#selfDown').addEventListener('change', (e) => {
    floorSelect.value = e.target.checked ? '1' : floorSelect.value;
    renderSummary();
  });

  const time = $('#timeSlot');
  for (let h = 8; h <= 20; h += 1) {
    const from = `${String(h).padStart(2, '0')}:00`;
    const to = `${String(h + 2).padStart(2, '0')}:00`;
    const o = document.createElement('option');
    o.value = `${from}-${to}`;
    o.textContent = `${from} - ${to}`;
    time.appendChild(o);
  }

  const dt = new Date();
  dt.setDate(dt.getDate() + 1);
  $('#date').value = dt.toISOString().slice(0, 10);

  $('#mapsBtn').addEventListener('click', () => {
    const w = appState.warehouses[0];
    const addr = encodeURIComponent(w?.address || '2-ой Грайвороновский пр-д 4стр2');
    window.open(`https://yandex.ru/maps/?text=${addr}`, '_blank');
  });

  $('#restoreBtn').addEventListener('click', () => {
    showModal(`<h3>Восстановить доступ</h3><input id="restorePhone" placeholder="+7 (___) ___-__-__"/><button id="sendRestore">Отправить запрос</button>`);
    wirePhoneMask($('#restorePhone'));
    $('#sendRestore').addEventListener('click', async () => {
      const phone = $('#restorePhone').value;
      await fetch('/api/restore-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
      showModal('<h3>Запрос отправлен администратору</h3>');
    });
  });

  $('#searchBtn').addEventListener('click', () => {
    showModal(`<h3>Поиск по S/N</h3><input id="snInput" placeholder="BOX-XXXXXXX"/><button id="findSn">Найти</button><div id="snResult"></div>`);
    $('#findSn').addEventListener('click', async () => {
      const sn = $('#snInput').value.trim();
      const res = await fetch(`/api/box/${encodeURIComponent(sn)}`);
      if (!res.ok) {
        $('#snResult').innerHTML = '<p>Такой номер не найден, попробуйте снова или обратитесь на склад.</p>';
        return;
      }
      const box = await res.json();
      $('#snResult').innerHTML = `
        <p><b>Статус:</b> ${box.statusLabel}</p>
        <p><b>S/N:</b> ${box.sn}</p>
        <p><b>Начало:</b> ${box.start_date}</p>
        <p><b>Окончание:</b> ${box.end_date}</p>
        <p><b>Телефон:</b> ${box.owner_phone}</p>
        <button data-action="return">Оформить возврат коробки</button>
        <button data-action="hour_issue">Выдача на 1час</button>
        <button data-action="utilize">Утилизировать</button>`;
      $('#snResult').querySelectorAll('button').forEach((b) => b.addEventListener('click', async () => {
        if (!confirm('Подтвердить действие?')) return;
        const r = await fetch(`/api/box/${encodeURIComponent(sn)}/action`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: b.dataset.action })
        });
        const data = await r.json();
        if (!r.ok) alert(data.message);
        else alert('Статус обновлен: ' + data.box.statusLabel);
      }));
    });
  });

  $('#logoBtn').addEventListener('click', () => {
    showModal('<h3>О сервисе</h3><p>Облако-BOX — выгодное хранение и переработка вещей с прозрачным расчётом, удобной логистикой и управлением коробами 24/7.</p>');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  $('#offerBtn').addEventListener('click', () => {
    showModal(`<h3>Оферта</h3><ol>
      <li>Коробки можно забрать в любой день, в выбранное время.</li>
      <li>Посещение склада по режиму работы склада.</li>
      <li>После 30 льготных дней допускается утилизация без права претензий.</li>
      <li>За неиспользованный срок хранения деньги не возмещаются.</li>
      <li>Не принимаем запрещенные предметы и объекты >2.5м по стороне.</li>
      <li>При обнаружении запрещенных предметов возможна утилизация без выплат.</li>
    </ol>`);
  });

  $('#orderBtn').addEventListener('click', async () => {
    const c = calculate();
    const phone = appState.logistics === 'pickup' ? $('#phone').value : $('#deliveryPhone').value;
    if (!phone) return alert('Введите телефон');

    const boxes = [
      { type: 'cardboard', count: parseNum('#cardQty') },
      { type: 'plastic', count: parseNum('#plasticQty') },
      { type: 'custom', count: parseNum('#customQty') },
      { type: 'eco', count: parseNum('#ecoQty') }
    ].filter((x) => x.count > 0);

    if (!boxes.length) return alert('Добавьте хотя бы один короб');

    const logisticsAddress = appState.logistics === 'delivery'
      ? `${$('#street').value}, д.${$('#house').value}, кв.${$('#flat').value}, подъезд ${$('#porch').value}, этаж ${$('#floor').value}, домофон ${$('#intercom').value}`
      : null;

    const payload = {
      phone,
      months: c.months,
      boxes,
      logisticsType: appState.logistics,
      logisticsPrice: c.logisticsPrice,
      logisticsAddress,
      floorExtra: c.floorExtra,
      total: c.total,
      breakdown: c.breakdown
    };

    const res = await fetch('/api/order', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return alert(data.message || 'Ошибка оформления');

    showModal(`
      <h3>Ваша заявка принята</h3>
      <p>Уникальная ссылка: <a href="${data.accessLink}" target="_blank">${location.origin}${data.accessLink}</a></p>
      <p><b>Серийные номера:</b> ${data.boxes.map((b) => b.sn).join(', ')}</p>
      <p><b>Итого:</b> ${rub(data.total)}</p>
      <button onclick="window.print()">Печать чек-листа А4</button>
      <p>Обязательно сделайте скриншот или сохраните документ с номерами для оплаты и хранения.</p>
    `);
  });

  loadWarehouses();
  renderSummary();
}

async function initClientPage() {
  if (!location.pathname.startsWith('/client/')) return;
  closeModalOnBg();
  const token = location.pathname.split('/').pop();
  const data = await fetch(`/api/client/${token}`).then((r) => r.json());
  $('#clientInfo').innerHTML = `<p>Телефон: ${data.client.phone}</p><p>Ссылка закреплена навсегда за номером.</p>`;
  $('#clientBoxes').innerHTML = data.boxes.map((box) => `
    <div class="box-card ${['issued','utilized'].includes(box.status) ? 'inactive' : ''}">
      <b>${box.sn}</b> — ${box.type} — ${box.statusLabel}
      <div>Срок: ${box.start_date} — ${box.end_date}</div>
      <button data-sn="${box.sn}" data-action="return">Оформить возврат</button>
      <button data-sn="${box.sn}" data-action="hour_issue">Выдача на 1час (+100р)</button>
      <button data-sn="${box.sn}" data-action="utilize">Утилизировать</button>
    </div>
  `).join('');

  $('#clientBoxes').querySelectorAll('button').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Подтвердить действие?')) return;
    const res = await fetch(`/api/box/${b.dataset.sn}/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: b.dataset.action })
    });
    const out = await res.json();
    if (!res.ok) alert(out.message);
    else location.reload();
  }));
}

async function initAdminPage() {
  if (location.pathname !== '/admin') return;
  const data = await fetch('/api/admin/overview').then((r) => r.json());
  const statusLabel = (s) => data.statuses[s] || s;

  const search = $('#adminSearch');
  const render = () => {
    const q = (search.value || '').toLowerCase();
    const boxes = data.boxes
      .filter((b) => !q || b.sn.toLowerCase().includes(q) || b.owner_phone.toLowerCase().includes(q))
      .sort((a, b) => Number(new Date(b.created_at)) - Number(new Date(a.created_at)));

    $('#adminBoxes').innerHTML = boxes.map((b) => `
      <div class="box-card ${new Date(b.end_date) < new Date() && b.status !== 'utilized' ? 'eco-box' : ''}">
        <b>${b.sn}</b> ${b.owner_phone} — ${statusLabel(b.status)}
        <div>${b.type} | ${b.start_date} → ${b.end_date}</div>
        <select data-sn="${b.sn}" class="statusChanger">
          ${Object.entries(data.statuses).map(([code, title]) => `<option value="${code}" ${b.status === code ? 'selected' : ''}>${title}</option>`).join('')}
        </select>
      </div>
    `).join('');

    document.querySelectorAll('.statusChanger').forEach((s) => s.addEventListener('change', async () => {
      await fetch(`/api/admin/box/${s.dataset.sn}/status`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: s.value })
      });
    }));
  };

  render();
  search.addEventListener('input', render);

  $('#adminChecks').innerHTML = data.checklists.map((c) => `<div class="box-card">${c.phone} — ${c.status} — ${rub(c.total)} <button onclick="window.print()">Печать А4</button></div>`).join('');
  $('#adminClients').innerHTML = data.clients.map((c) => `<div class="box-card">${c.phone} — <a href="${c.access_link}" target="_blank">${c.access_link}</a> <button onclick="navigator.clipboard.writeText('${location.origin}${c.access_link}')">Копировать ссылку</button></div>`).join('');
  $('#adminRequests').innerHTML = data.requests.map((r) => `<div class="box-card">${r.type} | ${r.phone} | ${r.box_sn || '-'} | ${new Date(r.created_at).toLocaleString('ru-RU')}</div>`).join('');

  $('#addWhBtn').addEventListener('click', async () => {
    await fetch('/api/admin/warehouses', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: $('#whName').value, address: $('#whAddr').value, hours: $('#whHours').value })
    });
    location.reload();
  });
}

initHomePage();
initClientPage();
initAdminPage();
