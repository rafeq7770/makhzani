/* مخزني — طبقة الحساب والمزامنة (v1)
   البيانات بتتخزن على سيرفر Supabase مقفول على صاحب الحساب،
   والمتصفح بيفضل شغال عادي أوفلاين وبيزامن لما النت يرجع. */
(function(){
  'use strict';
  var CFG = { url: 'https://gzrltsrnrecmxitvtmtd.supabase.co', anon: '__ANON_KEY__' };
  var SESSION_KEY = 'mkz-session-v1';
  var SYNC_KEY = 'mkz-sync-v1';
  var BACKUP_KEY = 'mkz-backup-v1';
  var DEVICE_KEY = 'mkz-device-v1';
  var AUTOSAVE_KEY = 'growth-advisor-autosave-v1';

  var session = null;
  var syncState = { lastSyncedAt: null };
  var cloudReady = false;
  var pushing = false;
  var pushAgain = false;
  var pushTimer = null;
  var offline = (typeof navigator !== 'undefined' && navigator.onLine === false);

  function el(id){ return document.getElementById(id); }
  function readJSON(k,d){ try { var r = localStorage.getItem(k); return r ? JSON.parse(r) : d; } catch(e){ return d; } }
  function writeJSON(k,v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }
  function delKey(k){ try { localStorage.removeItem(k); } catch(e){} }
  function deviceId(){
    var d = readJSON(DEVICE_KEY, null);
    if (!d) { d = 'dev-' + Math.random().toString(36).slice(2,8); writeJSON(DEVICE_KEY, d); }
    return d;
  }
  function pad2(n){ return (n<10?'0':'') + n; }
  function fmt(iso){
    try { var d = new Date(iso); if (isNaN(d.getTime())) return ''; return pad2(d.getDate())+'/'+pad2(d.getMonth()+1)+' '+pad2(d.getHours())+':'+pad2(d.getMinutes()); } catch(e){ return ''; }
  }
  function hasAny(d){
    if (!d || !d.values) return false;
    var v = d.values;
    for (var k in v) { if (Object.prototype.hasOwnProperty.call(v,k) && String(v[k]||'').trim() !== '') return true; }
    return false;
  }
  function isDataField(t){
    if (!t || !t.tagName) return false;
    var tag = String(t.tagName).toUpperCase();
    if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') return false;
    return String(t.type || '').toLowerCase() !== 'file';
  }

  /* ---------- الشكل ---------- */
  function setPill(text, tone){
    var p = el('mkzAcctPill');
    if (!p) return;
    p.textContent = text;
    p.style.background = tone === 'ok' ? '#dcfce7' : (tone === 'warn' ? '#fef3c7' : '#eef2ff');
    p.style.color = tone === 'ok' ? '#166534' : (tone === 'warn' ? '#92400e' : '#1e40af');
    p.style.borderColor = tone === 'ok' ? 'rgba(22,101,52,.2)' : (tone === 'warn' ? 'rgba(146,64,14,.2)' : 'rgba(29,78,216,.12)');
  }
  function setMsg(t){ var m = el('mkzMsg'); if (m) m.textContent = t || ''; }
  function setSyncLine(err){
    var s = el('mkzSyncLine');
    if (!s) return;
    if (!session) { s.textContent = ''; return; }
    var t = syncState.lastSyncedAt ? fmt(syncState.lastSyncedAt) : '';
    if (t) s.textContent = 'آخر مزامنة: ' + t + (err && err.message ? ' — ' + err.message : '');
    else s.textContent = err && err.message ? ('مش متزامن دلوقتي — ' + err.message) : 'لسه مفيش مزامنة.';
  }
  function render(){
    var inEl = el('mkzSignedIn'), outEl = el('mkzSignedOut');
    if (session) {
      if (inEl) inEl.hidden = false;
      if (outEl) outEl.hidden = true;
      if (el('mkzWho')) el('mkzWho').textContent = 'الحساب: ' + (session.user && session.user.email ? session.user.email : '');
      if (!offline) setPill(cloudReady ? 'متزامن ✓' : 'بيوصل بياناتك…', cloudReady ? 'ok' : '');
    } else {
      if (inEl) inEl.hidden = true;
      if (outEl) outEl.hidden = false;
      setPill(offline ? 'محلي — أوفلاين' : 'محلي فقط', offline ? 'warn' : '');
    }
    setSyncLine();
  }

  /* ---------- الشبكة ---------- */
  function req(method, path, body, opts){
    opts = opts || {};
    var headers = { 'apikey': CFG.anon, 'Content-Type': 'application/json' };
    if (opts.token) headers['Authorization'] = 'Bearer ' + opts.token;
    if (opts.headers) { for (var k in opts.headers) { if (Object.prototype.hasOwnProperty.call(opts.headers,k)) headers[k] = opts.headers[k]; } }
    return fetch(CFG.url + path, { method: method, headers: headers, body: body == null ? undefined : JSON.stringify(body) })
      .then(function(r){
        return r.text().then(function(t){
          var j = null;
          try { j = t ? JSON.parse(t) : null; } catch(e){ j = null; }
          return { status: r.status, ok: r.ok, body: j };
        });
      });
  }
  function saveSession(j){
    session = {
      access_token: j.access_token,
      refresh_token: j.refresh_token,
      expires_at: Date.now() + (((j.expires_in || 3600) - 60) * 1000),
      user: { id: (j.user && j.user.id) || '', email: (j.user && j.user.email) || '' }
    };
    writeJSON(SESSION_KEY, session);
  }
  function refreshSession(){
    if (!session || !session.refresh_token) return Promise.reject(new Error('مفيش جلسة'));
    return req('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token }).then(function(r){
      if (!r.ok || !r.body || !r.body.access_token) throw new Error('انتهت الجلسة — سجّل دخول تاني');
      var email = session.user && session.user.email;
      saveSession(r.body);
      if (!session.user.email && email) { session.user.email = email; writeJSON(SESSION_KEY, session); }
      return session;
    });
  }
  function freshToken(){
    if (!session) return Promise.reject(new Error('مفيش جلسة'));
    if (session.expires_at > Date.now()) return Promise.resolve(session.access_token);
    return refreshSession().then(function(s){ return s.access_token; });
  }
  function api(method, path, body, headers, retried){
    return freshToken().then(function(t){
      return req(method, path, body, { token: t, headers: headers }).then(function(r){
        if (r.status === 401 && !retried) return refreshSession().then(function(){ return api(method, path, body, headers, true); });
        return r;
      });
    });
  }
  function pullCloud(){
    return api('GET', '/rest/v1/shop_data?select=data,updated_at&limit=1').then(function(r){
      if (!r.ok) throw new Error('السيرفر رد ' + r.status);
      return (r.body && r.body[0]) || null;
    });
  }
  function pushCloud(data){
    if (!session) return Promise.resolve(false);
    var payload = { id: session.user.id, data: data, device: deviceId() };
    return api('POST', '/rest/v1/shop_data?on_conflict=id', payload, { 'Prefer': 'resolution=merge-duplicates,return=representation' }).then(function(r){
      if (!r.ok) throw new Error('الحفظ على السيرفر فشل (' + r.status + ')');
      var row = (r.body && r.body[0]) || null;
      if (row && row.updated_at) { syncState.lastSyncedAt = row.updated_at; writeJSON(SYNC_KEY, syncState); }
      return true;
    });
  }

  /* ---------- المزامنة ---------- */
  function reRender(){
    ['renderInventory','renderInventoryDashboard','renderStockCheckSheet','renderReorderDraft','renderSectorKpis'].forEach(function(fn){
      try { if (typeof window[fn] === 'function') window[fn](); } catch(e){}
    });
  }
  function applyCloudData(data){
    var local = readJSON(AUTOSAVE_KEY, null);
    if (local && local.data && hasAny(local.data)) {
      var same = false;
      try { same = JSON.stringify(local.data.values) === JSON.stringify((data && data.values) || {}); } catch(e){ same = false; }
      if (!same) writeJSON(BACKUP_KEY, { at: new Date().toISOString(), from: 'device', data: local.data });
    }
    if (typeof window.applyImported === 'function') window.applyImported(data, { silent: true });
    reRender();
  }
  function schedulePush(){
    if (!session || !cloudReady) return;
    if (!offline) setPill('بيحفظ…');
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(function(){ pushTimer = null; pushNow(); }, 1500);
  }
  function pushNow(){
    if (!session || !cloudReady) return Promise.resolve(false);
    if (pushing) { pushAgain = true; return Promise.resolve(false); }
    if (typeof window.collectData !== 'function') return Promise.resolve(false);
    pushing = true;
    var data = window.collectData();
    return pushCloud(data).then(function(ok){
      pushing = false;
      setPill('متزامن ✓', 'ok'); setSyncLine();
      if (pushAgain) { pushAgain = false; return pushNow(); }
      return ok;
    }).catch(function(e){
      pushing = false;
      setPill(offline || !navigator.onLine ? 'أوفلاين — هيتزامن' : 'مش متزامن ⚠', 'warn');
      setSyncLine(e);
      return false;
    });
  }
  function bootstrap(){
    if (!session) return Promise.resolve();
    cloudReady = false;
    if (!offline) setPill('بيوصل بياناتك…');
    return pullCloud().then(function(row){
      var local = readJSON(AUTOSAVE_KEY, null);
      var localData = local && local.data ? local.data : null;
      var localHas = hasAny(localData);
      var localAt = local && local.savedAt ? Date.parse(local.savedAt) : 0;
      if (!row) {
        cloudReady = true;
        if (localHas) return pushNow().then(function(){ setMsg('اترفعت بيانات اللي على الجهاز على السيرفر.'); });
        setPill('متزامن ✓', 'ok'); setSyncLine();
        return;
      }
      var cloudAt = Date.parse(row.updated_at) || 0;
      if (localHas && localAt && localAt > cloudAt + 60000) {
        writeJSON(BACKUP_KEY, { at: row.updated_at, from: 'cloud', data: row.data });
        cloudReady = true;
        return pushNow().then(function(){ setMsg('النسخة اللي على الجهاز كانت أحدث، فرفعتها. النسخة القديمة محفوظة كنسخة احتياطية.'); });
      }
      applyCloudData(row.data);
      syncState.lastSyncedAt = row.updated_at;
      writeJSON(SYNC_KEY, syncState);
      cloudReady = true;
      setPill('متزامن ✓', 'ok'); setSyncLine();
      if (localHas) setMsg('استرجعت بيانات حسابك من السيرفر على الجهاز ده.');
      return;
    }).catch(function(e){
      cloudReady = false;
      setPill(navigator.onLine ? 'مش متزامن ⚠' : 'أوفلاين — هيتزامن', 'warn');
      setSyncLine(e);
      setMsg('مش قادر أوصل للسيرفر دلوقتي. بياناتك محفوظة على الجهاز، وهتتزامن أول ما النت يرجع.');
    });
  }

  /* ---------- الدخول ---------- */
  function doAuth(kind){
    var email = (el('mkzEmail') && el('mkzEmail').value || '').trim();
    var pass = (el('mkzPass') && el('mkzPass').value) || '';
    if (!email || email.indexOf('@') < 1) { setMsg('اكتب بريد إلكتروني صح.'); return; }
    if (pass.length < 6) { setMsg('كلمة السر 6 حروف على الأقل.'); return; }
    setMsg(kind === 'up' ? 'بجهّز حسابك…' : 'بدخل…');
    setPill('بيوصل…');
    var path = kind === 'up' ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password';
    req('POST', path, { email: email, password: pass }).then(function(r){
      if (!r.ok || !r.body || !r.body.access_token) {
        var m = (r.body && (r.body.msg || r.body.error_description || r.body.error)) || ('خطأ ' + r.status);
        if (/already registered|already exists|user_already_exists/i.test(String(m))) m = 'الحساب ده موجود بالفعل — اضغط «دخول».';
        else if (/invalid login credentials/i.test(String(m))) m = 'البريد أو كلمة السر غلط.';
        else if (/password/i.test(String(m)) && /(short|least|characters)/i.test(String(m))) m = 'كلمة السر قصيرة — 6 حروف على الأقل.';
        else if (/invalid/i.test(String(m)) && /email/i.test(String(m))) m = 'البريد الإلكتروني مش مقبول.';
        setMsg(m);
        setPill(session ? 'متزامن ✓' : 'محلي فقط', session ? 'ok' : '');
        return;
      }
      saveSession(r.body);
      if (!session.user.email) { session.user.email = email; writeJSON(SESSION_KEY, session); }
      if (el('mkzPass')) el('mkzPass').value = '';
      setMsg('');
      render();
      return bootstrap();
    }).catch(function(){
      setMsg('مش قادر أوصل للسيرفر. جرّب تاني لما النت يرجع.');
      setPill('أوفلاين', 'warn');
    });
  }
  function signOut(){
    if (!window.confirm('تسجيل الخروج؟ بياناتك هتفضل محفوظة على الجهاز ده وعلى السيرفر.')) return;
    session = null; cloudReady = false;
    delKey(SESSION_KEY);
    setMsg('اتسجلت خروج. بياناتك على الجهاز زي ما هي.');
    render();
  }

  /* ---------- الربط ---------- */
  function wire(){
    var p = el('mkzAcctPill');
    if (p) {
      p.style.cursor = 'pointer';
      p.setAttribute('role', 'button');
      p.setAttribute('tabindex', '0');
      p.addEventListener('click', function(){ try { window.showScreen('moreCard'); } catch(e){} });
      p.addEventListener('keydown', function(ev){ if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); try { window.showScreen('moreCard'); } catch(e){} } });
    }
    var si = el('mkzSignIn'); if (si) si.addEventListener('click', function(){ doAuth('in'); });
    var su = el('mkzSignUp'); if (su) su.addEventListener('click', function(){ doAuth('up'); });
    var so = el('mkzSignOut'); if (so) so.addEventListener('click', signOut);
    var sn = el('mkzSyncNow');
    if (sn) sn.addEventListener('click', function(){
      setMsg('بزامن…');
      var step = cloudReady ? pushNow().then(bootstrap) : bootstrap();
      step.then(function(){ setMsg(cloudReady ? 'تمت المزامنة.' : 'لسه مش متزامن — شوف الرسالة فوق.'); });
    });
    var ex = el('mkzExport');
    if (ex) ex.addEventListener('click', function(){ if (typeof window.doExportData === 'function') window.doExportData(); });
    var bk = el('mkzRestoreBackup');
    if (bk) bk.addEventListener('click', function(){
      var b = readJSON(BACKUP_KEY, null);
      if (!b || !b.data) { setMsg('مفيش نسخة احتياطية.'); return; }
      if (!window.confirm('استرجاع النسخة الاحتياطية (' + (b.from === 'cloud' ? 'نسخة السيرفر القديمة' : 'نسخة الجهاز') + ' ' + fmt(b.at) + ')؟ اللي على الشاشة دلوقتي هيتبدل.')) return;
      applyCloudData(b.data);
      if (cloudReady) schedulePush();
      setMsg('رجّعت النسخة الاحتياطية.');
    });
    document.addEventListener('input', function(ev){ if (isDataField(ev.target)) schedulePush(); });
    document.addEventListener('change', function(ev){ if (isDataField(ev.target)) schedulePush(); });
    window.addEventListener('online', function(){
      offline = false;
      if (session && !cloudReady) bootstrap();
      else if (session) pushNow();
      else render();
    });
    window.addEventListener('offline', function(){
      offline = true;
      setPill('أوفلاين — هيتزامن', 'warn');
    });
    document.addEventListener('visibilitychange', function(){
      if (document.visibilityState === 'hidden' && session && cloudReady && pushTimer) {
        clearTimeout(pushTimer); pushTimer = null; pushNow();
      }
    });
  }

  function init(){
    session = readJSON(SESSION_KEY, null);
    syncState = readJSON(SYNC_KEY, { lastSyncedAt: null });
    if (!session || !session.access_token) session = null;
    wire();
    render();
    if (session) {
      if (offline) setPill('أوفلاين — هيتزامن', 'warn');
      else bootstrap();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.MKZCloud = {
    state: function(){ return { signedIn: !!session, email: session && session.user && session.user.email, cloudReady: cloudReady, lastSyncedAt: syncState.lastSyncedAt }; },
    syncNow: function(){ return cloudReady ? pushNow().then(bootstrap) : bootstrap(); },
    signIn: function(email, pass){ if (el('mkzEmail')) el('mkzEmail').value = email; if (el('mkzPass')) el('mkzPass').value = pass; doAuth('in'); },
    signUp: function(email, pass){ if (el('mkzEmail')) el('mkzEmail').value = email; if (el('mkzPass')) el('mkzPass').value = pass; doAuth('up'); },
    signOut: function(){ session = null; cloudReady = false; delKey(SESSION_KEY); render(); }
  };
})();
