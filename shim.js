/* Penghubung ke Google Sheets (Apps Script). Mengganti penyimpanan lokal agar data otomatis sinkron. */
(function () {
  const API = window.API_URL;
  const ADMIN_PAGE = window.IS_ADMIN_PAGE === true;
  // Tablet operator (window.OP_DAYS = 31) hanya mengambil data N hari terakhir supaya tetap ringan. Backoffice mengambil semua.
  const GET_URL = API + (window.OP_DAYS ? (API.includes('?') ? '&' : '?') + 'days=' + window.OP_DAYS : '');
  let rows = [], cfg, cs = [], ds = [], started = false, pin = '', loaded = false; // loaded = sudah pernah berhasil ambil data dari server
  try { pin = localStorage.getItem('pin') || ''; } catch (e) {}
  const post = b => fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(b) }).then(r => r.json());
  const snap = () => ({ docs: rows.map(d => ({ id: d.id, data: () => { const { id, ...x } = d; return x; } })) });
  const cfgSnap = () => ({ data: () => cfg, loaded });
  const fire = () => { cs.forEach(f => f(snap())); ds.forEach(f => f(cfgSnap())); };
  let pending = 0, wseq = 0, last = ''; // penyimpanan yang sedang berjalan & penanda urutan
  async function pull() {
    if (pending > 0) return; // jangan ambil data saat ada simpan berjalan (cegah data lama menimpa)
    const my = wseq;
    try {
      const r = await fetch(GET_URL).then(r => r.json());
      if (pending > 0 || my !== wseq) return; // hasil ini basi: ada perubahan sejak diminta
      if (!loaded) { loaded = true; last = ''; }
      const sig = JSON.stringify([r.rows, r.config]);
      if (sig === last) return;
      last = sig;
      rows = r.rows || [];
      cfg = r.config && Object.keys(r.config).length ? r.config : undefined;
      fire();
    } catch (e) {}
  }
  function start() {
    if (started) return; started = true; pull();
    setInterval(() => { if (!document.hidden) pull(); }, 5000);
  }
  async function write(b) {
    pending++; wseq++;
    let r;
    try { r = await post(Object.assign({ pin }, b)); }
    catch (e) { r = { ok: false, error: 'Koneksi gagal' }; }
    finally { pending--; wseq++; last = ''; }
    pull(); // sinkron ulang setelah simpan (berhasil atau gagal)
    if (!r.ok) throw new Error(r.error || 'Gagal menyimpan');
    return r;
  }
  const local = fn => { fn(); fire(); };
  const DB = {
    collection: () => ({
      doc: id => ({
        set: async d => { local(() => { rows = rows.filter(x => x.id !== id).concat({ id, ...d }); }); await write({ action: 'set', id, data: d }); },
        update: async d => { local(() => { rows = rows.map(x => x.id === id ? { ...x, ...d } : x); }); await write({ action: 'update', id, data: d }); },
        delete: async () => { local(() => { rows = rows.filter(x => x.id !== id); }); await write({ action: 'delete', id }); }
      }),
      onSnapshot: fn => { cs.push(fn); start(); fn(snap()); return () => {}; }
    }),
    doc: () => ({
      set: async d => { cfg = d; fire(); return await write({ action: 'config', data: d }); },
      onSnapshot: fn => { ds.push(fn); start(); fn(cfgSnap()); return () => {}; }
    })
  };
  // Login: PIN dicek ke server, lalu disimpan di browser supaya tidak minta ulang
  async function ensureAdmin() {
    if (!ADMIN_PAGE || !pin) return false;
    try { const r = await post({ action: 'check', pin }); if (r.ok) return true; } catch (e) { return false; }
    pin = ''; try { localStorage.removeItem('pin'); } catch (e) {}
    return false;
  }
  window.Auth = {
    login: async p => {
      const r = await post({ action: 'check', pin: p });
      if (!r.ok) return false;
      pin = p; try { localStorage.setItem('pin', p); } catch (e) {}
      return true;
    },
    logout: () => { pin = ''; try { localStorage.removeItem('pin'); } catch (e) {} },
    changePin: async (oldPin, newPin) => {
      const r = await post({ action: 'changepin', pin: oldPin, newPin });
      if (r.ok) { pin = newPin; try { localStorage.setItem('pin', newPin); } catch (e) {} }
      return r;
    }
  };
  window.claude = {
    use: async n => n === 'user' ? { canEdit: async () => ensureAdmin(), isOwner: async () => false }
      : n === 'db' ? DB
      : n === 'downloads' ? { save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); } }
      : null
  };
})();
