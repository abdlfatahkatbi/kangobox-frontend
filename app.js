// ───── أدوات ─────
const $ = (s, r = document) => r.querySelector(s);
const view = $('#view'), modal = $('#modal');

// قالب HTML يهرّب كل القيم تلقائياً (حماية من XSS)
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => v instanceof Safe ? v.s
  : Array.isArray(v) ? v.map(esc).join('')
  : v === false || v == null ? ''
  : String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const html = (s, ...v) => new Safe(s.reduce((a, p, i) => a + esc(v[i - 1]) + p));

const AR = {
  PENDING: 'بالانتظار', ACCEPTED: 'مقبول', REJECTED: 'مرفوض',
  NOT_STARTED: 'لم يبدأ', PACKING: 'التغليف', ON_THE_WAY: 'على الطريق', DELIVERED: 'تم التسليم',
  PACKED: 'مغلّف', IN_TRANSIT: 'بالنقل',
};
const STAGES = ['NOT_STARTED', 'PACKING', 'ON_THE_WAY', 'DELIVERED'];
const DECISIONS = ['PENDING', 'ACCEPTED', 'REJECTED'];
const tag = (v) => html`<span class="tag ${v}">${AR[v] || v}</span>`;
const activeTag = (on) => html`<span class="tag ${on ? 'on' : 'off'}">${on ? 'مفعّل' : 'موقوف'}</span>`;
const money = (v) => html`<bdi>$${Number(v ?? 0).toFixed(2)}</bdi>`;
const date = (v) => v ? new Date(v).toLocaleString('ar-SY-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }) : 'غير محدد';
const me = () => store.get()?.user;
const empty = (t) => html`<div class="empty">${t}</div>`;
const options = (list, sel, first) => html`${first ? html`<option value="">${first}</option>` : ''}${list.map((v) => html`<option value="${v}" ${v === sel ? 'selected' : ''}>${AR[v] || v}</option>`)}`;
const field = (name, label, type = 'text', extra = '', value = '') =>
  html`<label>${label}<input name="${name}" type="${type}" value="${value}" ${new Safe(extra)}></label>`;

let toastTimer;
function toast(msg, bad) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `show${bad ? ' bad' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = ''), 4500);
}
function openModal(content) {
  modal.innerHTML = html`${content}<p style="margin-top:12px"><button class="btn ghost small" data-close>إغلاق</button></p>`;
  modal.showModal();
}
modal.addEventListener('click', (e) => { if (e.target.dataset.close !== undefined) modal.close(); });

// ربط النماذج والأزرار مع منع الضغط المكرر وعرض الأخطاء
async function guard(btn, fn) {
  if (btn?.disabled) return;
  if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { toast(e.message, true); }
  finally { if (btn) btn.disabled = false; }
}
const onForm = (sel, fn, root = document) => $(sel, root)?.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;
  guard(e.submitter, () => fn(Object.fromEntries(new FormData(form)), form));
});
const onClick = (attr, fn, root = view) => root.querySelectorAll(`[data-${attr}]`).forEach((b) =>
  b.addEventListener('click', () => guard(b, () => fn(b.getAttribute(`data-${attr}`), b))));

const pager = (m) => !m || m.totalPages <= 1 ? '' : html`<div class="row">
  <button class="btn ghost small" data-page="${m.page - 1}" ${m.page <= 1 ? 'disabled' : ''}>السابق</button>
  <span>صفحة ${m.page} من ${m.totalPages}</span>
  <button class="btn ghost small" data-page="${m.page + 1}" ${m.page >= m.totalPages ? 'disabled' : ''}>التالي</button></div>`;

const steps = (stage) => html`<ol class="steps">${STAGES.map((s, i) => html`<li class="${i < STAGES.indexOf(stage) ? 'done' : s === stage ? 'now' : ''}">${AR[s]}</li>`)}</ol>`;

// ملصق الشحن: الشكل الموحّد لعرض أي طلب
const label = (o, body = '') => html`<article class="label">
  <header><bdi>${o.orderNumber}</bdi><span>${tag(o.moverDecision)}</span></header>
  <div>
    <div class="route"><b>من</b><span>${o.pickupAddress}${o.pickupFloor != null ? ` (طابق ${o.pickupFloor})` : ''}</span>
      <b>إلى</b><span>${o.dropoffAddress}${o.dropoffFloor != null ? ` (طابق ${o.dropoffFloor})` : ''}</span></div>
    <p class="muted">موعد النقل: ${date(o.scheduledAt)}، عدد الصناديق: ${o.boxesCount}، الإجمالي: ${money(o.estimatedTotal)}</p>
    ${steps(o.executionStage)}${body}
  </div></article>`;

// ───── رسمة الصناديق ─────
function boxStack(n) {
  const shown = Math.min(n, 21), perRow = 6;
  let out = '';
  for (let i = 0; i < shown; i++) {
    let row = 0, start = 0;
    while (i >= start + (perRow - row)) { start += perRow - row; row++; }
    const x = 20 + row * 29 + (i - start) * 58, y = 190 - row * 44;
    out += `<g><path d="M${x} ${y}h52v42h-52z" fill="#c8925a"/><path d="M${x} ${y}l8-8h52l-8 8z" fill="#e0b27d"/><path d="M${x + 52} ${y}l8-8v42l-8 8z" fill="#9c6b3b"/><path d="M${x + 21} ${y}h10v16h-10z" fill="#ffc21a"/></g>`;
  }
  return new Safe(`<svg class="stack" viewBox="0 0 390 240" role="img" aria-label="${n} صندوق">${out}</svg>`);
}

// قائمة الخدمات القابلة للاختيار (مشتركة بين التقدير والحجز)
const serviceChecks = (list) => html`<div class="checks">${list.map((s) => html`<label title="${s.description}">
  <span><input type="checkbox" data-svc="${s.id}">${s.name}<br><span class="muted">${money(s.price)}</span></span>
  <input type="number" min="1" value="1" aria-label="الكمية" data-qty="${s.id}"></label>`)}</div>`;
const pickedServices = () => [...view.querySelectorAll('[data-svc]:checked')].map((c) => ({
  serviceId: c.dataset.svc, quantity: Math.max(1, parseInt($(`[data-qty="${c.dataset.svc}"]`).value, 10) || 1),
}));
function liveEstimate(countInput) {
  let timer, seq = 0;
  const run = () => {
    const n = Math.min(100, Math.max(1, parseInt(countInput.value, 10) || 1));
    $('#stack').innerHTML = boxStack(n);
    $('#count').textContent = n;
    clearTimeout(timer);
    const mine = ++seq;
    timer = setTimeout(async () => {
      try {
        const r = await api('/bookings/estimate', { method: 'POST', body: { boxesCount: n, services: pickedServices() } });
        if (mine === seq) $('#total').innerHTML = money(r.estimatedTotal);
      } catch (e) { if (mine === seq && $('#total')) $('#total').textContent = 'غير متاح'; toast(e.message, true); }
    }, 600);
  };
  countInput.addEventListener('input', run);
  view.querySelectorAll('[data-svc],[data-qty]').forEach((i) => i.addEventListener('input', run));
  run();
}

// ───── صفحات الزائر ─────
async function home() {
  const services = await api('/services').catch((e) => { toast(e.message, true); return []; });
  return {
    body: html`<section class="hero">
      <div><h1>انقل بيتك صندوقاً صندوقاً، وأنت تعرف أين وصل كل واحد</h1>
        <p>استأجر الصناديق، اختر الخدمات، وتابع طلبك من التغليف حتى التسليم.</p>
        <div class="row"><a class="btn yellow" href="#/new">احجز نقلتك</a><a class="btn ghost" href="#/track">تتبّع طلب</a></div></div>
      <div class="stage"><div id="stack"></div>
        <label>عدد الصناديق: <b id="count">6</b><input id="boxes" type="range" min="1" max="100" value="6"></label>
        <span>السعر التقديري</span><div class="total" id="total">…</div></div>
    </section>
    <h2>أضف خدمات وشاهد السعر يتغيّر</h2>
    ${services.length ? serviceChecks(services) : empty('لا توجد خدمات متاحة حالياً.')}`,
    after: () => liveEstimate($('#boxes')),
  };
}

function track(number) {
  return {
    body: html`<div class="narrow card"><h2>تتبّع طلب</h2><form id="f">
      ${field('n', 'رقم الطلب', 'text', 'required class="ltr-in" placeholder="KGB-..."', number || '')}
      <button class="btn">تتبّع</button></form></div><div class="narrow" id="out"></div>`,
    after: () => {
      const show = async (n) => {
        $('#out').innerHTML = '';
        const r = await api(`/orders/track/${encodeURIComponent(n.trim())}`);
        $('#out').innerHTML = html`<article class="label"><header><bdi>${r.orderNumber}</bdi>${tag(r.status)}</header><div>${steps(r.stage)}</div></article>`;
      };
      onForm('#f', ({ n }) => show(n));
      if (number) guard(null, () => show(number));
    },
  };
}

const homeFor = (role) => ({ ADMIN: '#/admin', MOVER: '#/jobs', CUSTOMER: '#/orders' })[role] || '#/';
function signedIn(data) {
  store.set(data);
  location.hash = homeFor(data.user.role);
}

const login = () => ({
  body: html`<div class="narrow card"><h2>تسجيل الدخول</h2><form id="f">
    ${field('email', 'البريد الإلكتروني', 'email', 'required autocomplete="username"')}
    ${field('password', 'كلمة المرور', 'password', 'required minlength="6" autocomplete="current-password"')}
    <button class="btn">دخول</button></form>
    <p class="row between" style="margin-top:12px"><a href="#/register">حساب جديد</a><a href="#/forgot">نسيت كلمة المرور؟</a></p></div>`,
  after: () => onForm('#f', async (d) => signedIn(await api('/auth/login', { method: 'POST', body: d }))),
});

const PASS = 'required minlength="8" maxlength="64" pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*\\d).+" title="8 أحرف على الأقل، فيها حرف كبير وحرف صغير ورقم" autocomplete="new-password"';
const PHONE = 'pattern="\\+?[0-9]{8,15}" title="من 8 إلى 15 رقم"';
const personFields = (phoneRequired) => html`
  ${field('fullName', 'الاسم الكامل', 'text', 'required minlength="2" maxlength="80"')}
  ${field('email', 'البريد الإلكتروني', 'email', 'required maxlength="120"')}
  ${field('phone', 'رقم الهاتف', 'tel', PHONE + (phoneRequired ? ' required' : ''))}
  ${field('password', 'كلمة المرور', 'password', PASS)}`;

const register = () => ({
  body: html`<div class="narrow card"><h2>حساب زبون جديد</h2><form id="f">${personFields(true)}<button class="btn">إنشاء الحساب</button></form></div>`,
  after: () => onForm('#f', async (d) => signedIn(await api('/auth/register', { method: 'POST', body: d }))),
});

const forgot = () => ({
  body: html`<div class="narrow card"><h2>استعادة كلمة المرور</h2><form id="f">${field('email', 'البريد الإلكتروني', 'email', 'required')}<button class="btn">أرسل الرابط</button></form></div>`,
  after: () => onForm('#f', async (d) => {
    await api('/auth/forgot-password', { method: 'POST', body: d });
    toast('إذا كان البريد مسجلاً فسيصلك رابط خلال دقائق.');
  }),
});

const reset = (token) => ({
  body: html`<div class="narrow card"><h2>كلمة مرور جديدة</h2><form id="f">${field('newPassword', 'كلمة المرور الجديدة', 'password', PASS)}<button class="btn">حفظ</button></form></div>`,
  after: () => onForm('#f', async ({ newPassword }) => {
    await api('/auth/reset-password', { method: 'POST', body: { token, newPassword } });
    store.set(null);
    history.replaceState(null, '', '/#/login');
    render();
    toast('تغيّرت كلمة المرور. سجّل الدخول.');
  }),
});

// ───── الزبون ─────
async function newBooking() {
  const services = await api('/services');
  const u = me();
  return {
    body: html`<h2>حجز نقلة</h2><form id="f"><div class="cols">
      <div class="card"><h3>التفاصيل</h3>
        ${field('customerName', 'اسم المستلم', 'text', 'required maxlength="80"', u.fullName)}
        ${field('customerPhone', 'الهاتف', 'tel', 'required ' + PHONE, u.phone || '')}
        ${field('pickupAddress', 'عنوان الانطلاق', 'text', 'required maxlength="300"')}
        ${field('pickupFloor', 'طابق الانطلاق (اختياري)', 'number', 'min="0"')}
        ${field('dropoffAddress', 'عنوان الوصول', 'text', 'required maxlength="300"')}
        ${field('dropoffFloor', 'طابق الوصول (اختياري)', 'number', 'min="0"')}
        ${field('roomsCount', 'عدد الغرف (اختياري)', 'number', 'min="1"')}
        ${field('pickupScheduledAt', 'موعد استلام الصناديق الفارغة (اختياري)', 'datetime-local')}
        ${field('scheduledAt', 'موعد النقل', 'datetime-local', 'required')}</div>
      <div><div class="stage" style="margin-bottom:16px"><div id="stack"></div>
        <label>عدد الصناديق: <b id="count"></b><input name="boxesCount" id="boxes" type="number" min="1" max="100" value="5" required></label>
        <span>السعر التقديري</span><div class="total" id="total">…</div></div>
        ${serviceChecks(services)}<button class="btn yellow">تأكيد الحجز</button></div>
    </div></form>`,
    after: () => {
      liveEstimate($('#boxes'));
      onForm('#f', async (d) => {
        const body = { services: pickedServices() };
        for (const [k, v] of Object.entries(d)) {
          if (v === '') continue;
          body[k] = /Floor|Count/.test(k) ? Number(v) : k.endsWith('At') ? new Date(v).toISOString() : v;
        }
        const r = await api('/bookings', { method: 'POST', body });
        location.hash = '#/orders';
        toast(`تم الحجز. رقم الطلب:\n${r.orderNumber}`);
      });
    },
  };
}

// يجلب كل صناديق المستخدم (الباك لا يفلتر حسب الطلب)
async function allBoxes() {
  const items = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const r = await api(`/boxes${qs({ page, limit: 100 })}`);
    items.push(...r.items);
    pages = r.meta.totalPages;
  }
  return items;
}

async function myOrders(_, q) {
  const r = await api(`/bookings${qs({ page: q.page || 1, limit: 8, stage: q.stage, decision: q.decision })}`);
  return {
    body: html`<div class="row between"><h2>طلباتي</h2><a class="btn yellow" href="#/new">حجز جديد</a></div>
      <form id="filter" class="row card"><label>القرار<select name="decision">${options(DECISIONS, q.decision, 'الكل')}</select></label>
        <label>المرحلة<select name="stage">${options(STAGES, q.stage, 'الكل')}</select></label><button class="btn ghost">تصفية</button></form>
      ${r.items.length ? r.items.map((o) => label(o, html`<div class="row"><a class="btn small" href="#/boxes?order=${o.orderNumber}">صناديق الطلب</a><a class="btn ghost small" href="#/track/${o.orderNumber}">تتبّع</a></div>`))
        : empty('لا توجد طلبات هنا. ابدأ بحجز جديد.')}${pager(r.meta)}`,
  };
}

// ───── الصناديق (كل الأدوار) ─────
async function boxes(_, q) {
  const [stats, all] = await Promise.all([api('/boxes/stats'), allBoxes()]);
  const list = all.filter((b) => (!q.order || b.order.orderNumber === q.order) && (!q.status || b.status === q.status))
    .sort((a, b) => a.boxCode.localeCompare(b.boxCode, 'en', { numeric: true }));
  const page = Number(q.page) || 1, size = 12;
  return {
    body: html`<h2>الصناديق</h2>
      <div class="stats">${[['الكل', stats.total], ['بالانتظار', stats.pending], ['مغلّف', stats.packed], ['بالنقل', stats.inTransit], ['تم التسليم', stats.delivered]].map(([t, n]) => html`<div><strong>${n}</strong>${t}</div>`)}</div>
      <form id="filter" class="row card"><label>الحالة<select name="status">${options(['PENDING', 'PACKED', 'IN_TRANSIT', 'DELIVERED'], q.status, 'الكل')}</select></label>
        <label>رقم الطلب<input name="order" class="ltr-in" value="${q.order}"></label><button class="btn ghost">تصفية</button>
        <button type="button" class="btn ghost" data-scan="1">بحث برمز QR</button></form>
      <div class="cols">${list.slice((page - 1) * size, page * size).map((b) => html`<div class="card">
        <div class="row between"><h3>${b.boxName || 'صندوق بدون اسم'}</h3>${tag(b.status)}</div>
        <p class="muted"><bdi>${b.boxCode}</bdi></p>
        <p>${b.room || 'الغرفة غير محددة'}${b.isFragile ? html` <span class="tag off">قابل للكسر</span>` : ''}</p>
        <p class="muted">${b.contents?.length ? b.contents.join('، ') : 'لم تُسجّل المحتويات بعد'}</p>
        <div class="row"><button class="btn small" data-edit="${b.id}">تعديل</button><button class="btn ghost small" data-qr="${b.id}">رمز QR</button>
          <button class="btn ghost small" data-add="${b.orderId}">صندوق إضافي</button></div></div>`)}</div>
      ${list.length ? pager({ page, totalPages: Math.ceil(list.length / size) }) : empty('لا توجد صناديق مطابقة.')}`,
    after: () => {
      const form = (box, done) => {
        openModal(html`<h3>${box.id ? 'تعديل الصندوق' : 'صندوق إضافي'}</h3><form id="bf">
          ${field('boxName', 'اسم الصندوق', 'text', 'maxlength="100"', box.boxName || '')}
          ${field('room', 'الغرفة', 'text', 'maxlength="100"', box.room || '')}
          <label>المحتويات (كل غرض بسطر)<textarea name="contents" rows="4">${(box.contents || []).join('\n')}</textarea></label>
          <label><input type="checkbox" name="isFragile" ${box.isFragile ? 'checked' : ''}>قابل للكسر</label>
          <button class="btn">حفظ</button></form>`);
        onForm('#bf', async (d) => {
          const body = { isFragile: 'isFragile' in d, contents: d.contents.split('\n').map((s) => s.trim()).filter(Boolean) };
          if (d.boxName.trim()) body.boxName = d.boxName.trim();
          if (d.room.trim()) body.room = d.room.trim();
          await done(body);
          modal.close(); await render(); toast('تم الحفظ');
        }, modal);
      };
      onClick('edit', (id) => form(all.find((b) => b.id === id), (body) => api(`/boxes/${id}`, { method: 'PATCH', body })));
      onClick('add', (orderId) => form({}, (body) => api('/boxes', { method: 'POST', body: { ...body, orderId } })));
      onClick('qr', async (id) => {
        const r = await api(`/boxes/${id}/qr`);
        openModal(html`<h3><bdi>${r.boxCode}</bdi></h3><img src="${r.imageUrl}" alt="رمز QR للصندوق"><p class="muted">الرابط صالح لخمس دقائق.</p>`);
      });
      onClick('scan', () => {
        openModal(html`<h3>بحث برمز QR</h3><form id="sf">${field('code', 'النص المقروء من الرمز', 'text', 'required class="ltr-in"')}<button class="btn">بحث</button></form><div id="found"></div>`);
        onForm('#sf', async ({ code }) => {
          const b = await api(`/boxes/qr/${encodeURIComponent(code.trim())}`);
          $('#found').innerHTML = html`<div class="card"><bdi>${b.boxCode}</bdi> ${tag(b.status)}<p>${b.boxName} ${b.room}</p><p>${(b.contents || []).join('، ')}</p></div>`;
        }, modal);
      });
    },
  };
}

// ───── الناقل ─────
async function jobs(_, q) {
  const r = await api(`/mover/dashboard${qs({ page: q.page || 1, limit: 8, moverDecision: q.moverDecision, executionStage: q.executionStage })}`);
  const s = r.summary, next = (o) => STAGES[STAGES.indexOf(o.executionStage) + 1];
  return {
    body: html`<h2>مهامي</h2>
      <div class="stats"><div><strong>${s.assignedOrders}</strong>طلبات مسندة</div><div><strong>${s.byDecision.PENDING}</strong>بانتظار قرارك</div>
        <div><strong>${s.byExecutionStage.ON_THE_WAY}</strong>على الطريق</div><div><strong>${s.byExecutionStage.DELIVERED}</strong>تم تسليمها</div></div>
      <form id="filter" class="row card"><label>القرار<select name="moverDecision">${options(DECISIONS, q.moverDecision, 'الكل')}</select></label>
        <label>المرحلة<select name="executionStage">${options(STAGES, q.executionStage, 'الكل')}</select></label><button class="btn ghost">تصفية</button></form>
      ${r.orders.items.length ? r.orders.items.map((o) => label(o, html`
        <p>${o.customerName}، <a href="tel:${o.customerPhone}"><bdi>${o.customerPhone}</bdi></a></p>
        <p class="muted">${o.orderServices.map((x) => `${x.service.name} × ${x.quantity}`).join('، ')}</p>
        ${o.rejectionReason ? html`<p class="error">${o.rejectionReason}</p>` : ''}
        <div class="row">
          ${o.moverDecision === 'PENDING' ? html`<button class="btn" data-accept="${o.id}">قبول الطلب</button><button class="btn danger" data-reject="${o.id}">رفض</button>` : ''}
          ${o.moverDecision === 'ACCEPTED' && next(o) ? html`<button class="btn yellow" data-next="${o.id}" data-to="${next(o)}">انتقل إلى: ${AR[next(o)]}</button>` : ''}
          <a class="btn ghost small" href="#/boxes?order=${o.orderNumber}">الصناديق</a></div>`))
        : empty('لا توجد مهام مطابقة.')}${pager(r.orders.pagination)}`,
    after: () => {
      const decide = async (id, body) => { await api(`/mover/orders/${id}/decision`, { method: 'POST', body }); await render(); toast('سُجّل قرارك'); };
      onClick('accept', (id) => decide(id, { decision: 'ACCEPTED' }));
      onClick('reject', (id) => {
        openModal(html`<h3>رفض الطلب</h3><form id="rf"><label>سبب الرفض<textarea name="reason" required maxlength="500"></textarea></label><button class="btn danger">تأكيد الرفض</button></form>`);
        onForm('#rf', async ({ reason }) => { await decide(id, { decision: 'REJECTED', rejectionReason: reason }); modal.close(); }, modal);
      });
      onClick('next', async (id, b) => { await api(`/mover/orders/${id}/stage`, { method: 'PATCH', body: { stage: b.dataset.to } }); await render(); toast('تحدّثت المرحلة'); });
    },
  };
}

// ───── الأدمن ─────
async function admin() {
  const d = await api('/admin/dashboard');
  const block = (title, entries) => html`<h3>${title}</h3><div class="stats">${entries.map(([t, n]) => html`<div><strong>${n}</strong>${t}</div>`)}</div>`;
  return {
    body: html`<h2>نظرة عامة</h2>
      ${block(`الطلبات: ${d.orders.total}`, DECISIONS.map((k) => [AR[k], d.orders.byDecision[k]]))}
      ${block('مراحل الطلبات المقبولة', STAGES.map((k) => [AR[k], d.orders.byExecutionStage[k]]))}
      ${block('الزبائن', [['الكل', d.customers.total], ['مفعّل', d.customers.active], ['موقوف', d.customers.inactive]])}
      ${block('الناقلون', [['الكل', d.movers.total], ['مفعّل', d.movers.active], ['موقوف', d.movers.inactive]])}`,
  };
}

async function adminOrders(_, q) {
  const r = await api(`/admin/orders${qs({ page: q.page || 1, limit: 10, moverDecision: q.moverDecision, executionStage: q.executionStage, orderNumber: q.orderNumber })}`);
  return {
    body: html`<h2>الطلبات</h2><form id="filter" class="row card">
        <label>رقم الطلب<input name="orderNumber" class="ltr-in" maxlength="40" value="${q.orderNumber}"></label>
        <label>القرار<select name="moverDecision">${options(DECISIONS, q.moverDecision, 'الكل')}</select></label>
        <label>المرحلة<select name="executionStage">${options(STAGES, q.executionStage, 'الكل')}</select></label><button class="btn ghost">تصفية</button></form>
      ${r.items.length ? html`<div class="card scroll"><table><tr><th>الطلب</th><th>الزبون</th><th>الناقل</th><th>القرار</th><th>المرحلة</th><th>الإجمالي</th></tr>
        ${r.items.map((o) => html`<tr><td><a href="#/admin-order/${o.id}"><bdi>${o.orderNumber.slice(0, 12)}…</bdi></a></td><td>${o.customerName}</td>
          <td>${o.mover?.fullName || 'لم يُسند'}</td><td>${tag(o.moverDecision)}</td><td>${tag(o.executionStage)}</td><td>${money(o.estimatedTotal)}</td></tr>`)}</table></div>`
        : empty('لا توجد طلبات مطابقة.')}${pager(r.pagination)}`,
  };
}

async function adminOrder(id) {
  const [o, movers] = await Promise.all([api(`/admin/orders/${id}`), api('/admin/movers?isActive=true')]);
  return {
    body: html`<p><a href="#/admin-orders">رجوع إلى الطلبات</a></p>
      ${label(o, html`<p>${o.customerName}، <bdi>${o.customerPhone}</bdi></p><p>الناقل: ${o.mover?.fullName || 'لم يُسند'}</p>
        ${o.rejectionReason ? html`<p class="error">سبب الرفض: ${o.rejectionReason}</p>` : ''}`)}
      <div class="cols">
        ${o.moverDecision === 'PENDING' ? html`<form id="assign" class="card"><h3>إسناد ناقل</h3><label>الناقل<select name="moverId" required>
          <option value="">اختر</option>${movers.map((m) => html`<option value="${m.id}" ${m.id === o.moverId ? 'selected' : ''}>${m.fullName}</option>`)}</select></label><button class="btn">إسناد</button></form>` : ''}
        ${o.moverDecision === 'ACCEPTED' ? html`<form id="stage" class="card"><h3>تصحيح المرحلة</h3><label>المرحلة<select name="stage">${options(STAGES.filter((s) => s !== o.executionStage))}</select></label>
          ${field('reason', 'سبب التصحيح', 'text', 'required maxlength="500"')}<button class="btn">حفظ</button></form>` : ''}
        <div class="card"><h3>الخدمات</h3>${o.orderServices.length ? o.orderServices.map((x) => html`<p>${x.service.name} × ${x.quantity}: ${money(x.unitPrice * x.quantity)}</p>`) : html`<p class="muted">بدون خدمات إضافية</p>`}</div>
        <div class="card"><h3>سجل المراحل</h3>${o.stageLogs.length ? o.stageLogs.map((l) => html`<p>${AR[l.previousStage]} ← ${AR[l.stage]}<br><span class="muted">${l.actor.fullName}، ${date(l.changedAt)} ${l.reason}</span></p>`) : html`<p class="muted">لا تغييرات بعد</p>`}</div>
      </div><a class="btn ghost" href="#/boxes?order=${o.orderNumber}">صناديق الطلب (${o._count.boxes})</a>`,
    after: () => {
      onForm('#assign', async (body) => { await api(`/admin/orders/${id}/assign-mover`, { method: 'PATCH', body }); await render(); toast('تم الإسناد'); });
      onForm('#stage', async (body) => { await api(`/admin/orders/${id}/stage`, { method: 'PATCH', body }); await render(); toast('تم التصحيح'); });
    },
  };
}

async function catalog(_, q) {
  const [r, pricing] = await Promise.all([
    api(`/admin/services${qs({ page: q.page || 1, limit: 10, search: q.search, isActive: q.isActive })}`),
    api('/admin/pricing').catch((e) => { if (e.status === 404) return {}; throw e; }),
  ]);
  return {
    body: html`<h2>الأسعار والخدمات</h2>
      <form id="price" class="card row">${field('boxRentalPrice', 'سعر استئجار الصندوق ($)', 'number', 'required min="0.01" step="0.01"', pricing.boxRentalPrice || '')}<button class="btn">حفظ السعر</button></form>
      <form id="filter" class="card row">${field('search', 'بحث', 'search', '', q.search || '')}
        <label>الحالة<select name="isActive"><option value="">الكل</option><option value="true" ${q.isActive === 'true' ? 'selected' : ''}>مفعّلة</option><option value="false" ${q.isActive === 'false' ? 'selected' : ''}>موقوفة</option></select></label>
        <button class="btn ghost">تصفية</button><button type="button" class="btn yellow" data-edit="">خدمة جديدة</button></form>
      <div class="card scroll"><table><tr><th>الخدمة</th><th>السعر</th><th>الحالة</th><th></th></tr>
        ${r.items.map((s) => html`<tr><td><b>${s.name}</b><br><span class="muted">${s.description}</span></td><td>${money(s.price)}</td><td>${activeTag(s.isActive)}</td>
          <td><div class="row"><button class="btn small" data-edit="${s.id}">تعديل</button><button class="btn ghost small" data-toggle="${s.id}">${s.isActive ? 'إيقاف' : 'تفعيل'}</button><button class="btn danger small" data-del="${s.id}">حذف</button></div></td></tr>`)}</table></div>
      ${pager(r.meta)}`,
    after: () => {
      const done = async (msg) => { await render(); toast(msg); };
      onForm('#price', async (d) => { await api('/admin/pricing', { method: 'PATCH', body: d }); await done('حُفظ السعر'); });
      onClick('toggle', async (id) => { await api(`/admin/services/${id}/toggle`, { method: 'PATCH' }); await done('تغيّرت الحالة'); });
      onClick('del', async (id) => { if (!confirm('حذف الخدمة نهائياً؟')) return; await api(`/admin/services/${id}`, { method: 'DELETE' }); await done('حُذفت الخدمة'); });
      onClick('edit', (id) => {
        const s = r.items.find((x) => x.id === id) || {};
        openModal(html`<h3>${id ? 'تعديل الخدمة' : 'خدمة جديدة'}</h3><form id="sv">
          ${field('name', 'الاسم', 'text', 'required maxlength="100"', s.name || '')}
          ${field('description', 'الوصف', 'text', '', s.description || '')}
          ${field('price', 'السعر ($)', 'number', 'required min="0.01" step="0.01"', s.price || '')}<button class="btn">حفظ</button></form>`);
        onForm('#sv', async (body) => {
          await api(id ? `/admin/services/${id}` : '/admin/services', { method: id ? 'PUT' : 'POST', body });
          modal.close(); await done('تم الحفظ');
        }, modal);
      });
    },
  };
}

async function people(kind = 'movers') {
  if (!['movers', 'customers', 'admins'].includes(kind)) kind = 'movers';
  const list = await api(`/admin/${kind}`);
  const names = { movers: 'الناقلون', customers: 'الزبائن', admins: 'المدراء' };
  const canEdit = kind !== 'customers';
  return {
    body: html`<h2>المستخدمون</h2><div class="row" style="margin-bottom:16px">${Object.entries(names).map(([k, t]) => html`<a class="btn small ${k === kind ? '' : 'ghost'}" href="#/people/${k}">${t}</a>`)}</div>
      <div class="cols"><div class="card scroll">${list.length ? html`<table><tr><th>الاسم</th><th>التواصل</th><th>الحالة</th>${canEdit ? html`<th></th>` : ''}</tr>
        ${list.map((u) => html`<tr><td>${u.fullName}</td><td><bdi>${u.email}</bdi><br><bdi>${u.phone}</bdi></td><td>${activeTag(u.isActive)}</td>
          ${canEdit ? html`<td>${u.id === me().id ? '' : html`<button class="btn ghost small" data-status="${u.id}" data-to="${!u.isActive}">${u.isActive ? 'إيقاف' : 'تفعيل'}</button>`}</td>` : ''}</tr>`)}</table>` : empty('لا يوجد أحد بعد.')}</div>
        ${canEdit ? html`<form id="add" class="card"><h3>${kind === 'movers' ? 'ناقل جديد' : 'مدير جديد'}</h3>${personFields(false)}<button class="btn">إنشاء</button></form>` : ''}</div>`,
    after: () => {
      onClick('status', async (id, b) => { await api(`/admin/${kind}/${id}/status`, { method: 'PATCH', body: { isActive: b.dataset.to === 'true' } }); await render(); });
      onForm('#add', async (d) => { if (!d.phone) delete d.phone; await api(`/admin/${kind}`, { method: 'POST', body: d }); await render(); toast('أُنشئ الحساب'); });
    },
  };
}

// ───── الحساب ─────
async function account() {
  const [u, sessions] = await Promise.all([api('/auth/me'), api('/auth/sessions')]);
  const out = (msg) => { store.set(null); location.hash = '#/login'; toast(msg); };
  return {
    body: html`<h2>${u.fullName}</h2><p class="muted"><bdi>${u.email}</bdi></p>
      <div class="cols"><form id="pw" class="card"><h3>تغيير كلمة المرور</h3>${field('currentPassword', 'الحالية', 'password', 'required minlength="8"')}${field('newPassword', 'الجديدة', 'password', PASS)}<button class="btn">تغيير</button></form>
        <div class="card"><h3>الأجهزة المتصلة</h3>${sessions.map((s) => html`<p><bdi class="muted">${s.userAgent || 'جهاز غير معروف'}</bdi><br>${date(s.updatedAt)}
          ${s.isCurrent ? html` <span class="tag on">هذا الجهاز</span>` : html` <button class="btn danger small" data-revoke="${s.id}">إنهاء</button>`}</p>`)}
          <div class="row"><button class="btn ghost" data-logout="logout">تسجيل الخروج</button><button class="btn danger" data-logout="logout-all">الخروج من كل الأجهزة</button></div></div></div>`,
    after: () => {
      onForm('#pw', async (body) => { await api('/auth/change-password', { method: 'PATCH', body }); out('تغيّرت كلمة المرور. سجّل الدخول من جديد.'); });
      onClick('revoke', async (id) => { await api(`/auth/sessions/${id}`, { method: 'DELETE' }); await render(); });
      onClick('logout', async (path) => { await api(`/auth/${path}`, { method: 'POST' }); out('تم تسجيل الخروج'); });
    },
  };
}

// ───── التوجيه ─────
const ALL = ['ADMIN', 'MOVER', 'CUSTOMER'];
const routes = {
  '': [home], track: [track], login: [login], register: [register], forgot: [forgot],
  new: [newBooking, ['CUSTOMER']], orders: [myOrders, ['CUSTOMER']],
  boxes: [boxes, ALL], account: [account, ALL], jobs: [jobs, ['MOVER']],
  admin: [admin, ['ADMIN']], 'admin-orders': [adminOrders, ['ADMIN']], 'admin-order': [adminOrder, ['ADMIN']],
  catalog: [catalog, ['ADMIN']], people: [people, ['ADMIN']],
};
const NAV = {
  GUEST: [['', 'الرئيسية'], ['track', 'تتبّع'], ['login', 'دخول']],
  CUSTOMER: [['', 'الرئيسية'], ['orders', 'طلباتي'], ['new', 'حجز جديد'], ['boxes', 'صناديقي'], ['track', 'تتبّع'], ['account', 'حسابي']],
  MOVER: [['jobs', 'مهامي'], ['boxes', 'الصناديق'], ['account', 'حسابي']],
  ADMIN: [['admin', 'نظرة عامة'], ['admin-orders', 'الطلبات'], ['boxes', 'الصناديق'], ['catalog', 'الأسعار والخدمات'], ['people', 'المستخدمون'], ['account', 'حسابي']],
};

let renderId = 0;
async function render() {
  const mine = ++renderId;
  const [pathPart, query = ''] = location.hash.slice(2).split('?');
  let [name, param] = pathPart.split('/');
  const q = Object.fromEntries(new URLSearchParams(query));
  const resetToken = location.pathname === '/reset-password' && new URLSearchParams(location.search).get('token');

  $('#top').innerHTML = html`<div class="bar"><a class="logo" href="#/">Kan Go Box</a><nav>${NAV[me()?.role || 'GUEST'].map(([h, t]) => html`<a href="#/${h}" ${h === name ? new Safe('aria-current="page"') : ''}>${t}</a>`)}</nav></div>`;

  const [page, roles] = resetToken ? [() => reset(resetToken)] : routes[name] || routes[''];
  if (roles && !me()) { location.hash = '#/login'; return; }
  if (roles && !roles.includes(me().role)) { location.hash = homeFor(me().role); return; }

  try {
    const result = await page(param, q);
    if (mine !== renderId) return;
    view.innerHTML = result.body;
    result.after?.();
    onClick('page', (p) => { location.hash = `#/${pathPart}${qs({ ...q, page: p })}`; });
    onForm('#filter', (d) => {
      const next = `#/${pathPart}${qs(d)}`;
      if (location.hash === next) return render();
      location.hash = next;
    });
  } catch (e) {
    if (mine === renderId) view.innerHTML = html`<p class="error">${e.message}</p>`;
  }
}
addEventListener('hashchange', () => { modal.close(); scrollTo(0, 0); render(); });
render();
