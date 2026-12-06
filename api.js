// طبقة الاتصال بالباك: توكنات، تجديد تلقائي، وفك غلاف { success, message, data }
const store = {
  get() { try { return JSON.parse(localStorage.getItem('kgb') || 'null'); } catch { return this.mem; } },
  set(v) { this.mem = v; try { v ? localStorage.setItem('kgb', JSON.stringify(v)) : localStorage.removeItem('kgb'); } catch {} },
  mem: null,
};

let refreshing = null;

async function raw(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (window.KGB_API.includes('ngrok')) headers['ngrok-skip-browser-warning'] = '1';
  let res;
  try {
    res = await fetch(window.KGB_API + path, { method, headers, body: body && JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error('تعذّر الاتصال بالسيرفر. تأكد أن الباك شغّال وأن العنوان بملف config.js صحيح.'), { status: 0 });
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = res.status === 429 ? 'طلبات كثيرة بوقت قصير. انتظر دقيقة وجرّب.'
      : json.errors?.length ? json.errors.join('\n') : json.message || `خطأ ${res.status}`;
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return json.data;
}

// الـ refresh token يُستخدم مرة وحدة، وإعادة استخدامه تلغي كل الجلسات، لذلك طلب تجديد واحد فقط
function refresh(oldToken) {
  const run = async () => {
    const s = store.get();
    if (!s) throw new Error('انتهت الجلسة');
    if (s.accessToken !== oldToken) return; // تبويب آخر جدّدها
    try {
      const t = await raw('/auth/refresh', { method: 'POST', body: { refreshToken: s.refreshToken } });
      store.set({ ...s, ...t });
    } catch (e) {
      if (e.status === 401) store.set(null);
      throw e;
    }
  };
  refreshing ||= (navigator.locks ? navigator.locks.request('kgb-refresh', run) : run())
    .finally(() => { refreshing = null; });
  return refreshing;
}

async function api(path, opts = {}) {
  const token = store.get()?.accessToken;
  try {
    return await raw(path, { ...opts, token });
  } catch (e) {
    const isAuthCall = /^\/auth\/(login|register|refresh|change-password)/.test(path);
    if (e.status !== 401 || !token || isAuthCall) throw e;
    try { await refresh(token); }
    catch (err) { if (!store.get()) location.hash = '#/login'; throw err; }
    return raw(path, { ...opts, token: store.get().accessToken });
  }
}

const qs = (o) => {
  const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null));
  return p.size ? `?${p}` : '';
};
