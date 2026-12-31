import { initAreaRates, startAreaRates, stopAreaRates } from './areaRates';
import { ratesNear } from './rateExtras';
import { excelFile, printDoc } from './letterhead';
    const CLIENT_ID  = '149666864129-qt3uv9hj6kfmbl3kvpe0dq8k3earcjro.apps.googleusercontent.com';
    const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycby1FEWh_4WZw8LA3kY1sveYipnBwpcwEEbh_PKbV7YskVc1Nu8xu0WTss-GYN3sJiZ4/exec';
    let names: Record<string, string> = {};
    const FIREBASE_VAPID_KEY = 'BATigbYZrHDdKMjqKvnHQFdrx5exQtUnflQvqvdF-2LB9WfGfLx1nWqJovVgmoDMKJKJ4Vd8BfM1sRX81NA06Eg';
    const FIREBASE_CONFIG = {
      apiKey: 'AIzaSyAyllLkFC0xdlCgdlX0Wfi0K-qVBTM_zbk',
      authDomain: 'reckoner-tracker.firebaseapp.com',
      projectId: 'reckoner-tracker',
      storageBucket: 'reckoner-tracker.firebasestorage.app',
      messagingSenderId: '718583768791',
      appId: '1:718583768791:web:f6870ff403a32398dbb292'
    };

    let messaging = null;
    if (typeof firebase !== 'undefined' && FIREBASE_CONFIG.apiKey !== 'YOUR_FIREBASE_API_KEY') {
      firebase.initializeApp(FIREBASE_CONFIG);
      messaging = firebase.messaging();
      messaging.onMessage((payload) => {
        const title = (payload.notification && payload.notification.title) || 'Notification';
        const body = (payload.notification && payload.notification.body) || '';
        pushNotification('info', title, body);
        showToast('info', title, body);
        // Firebase shows no system notification while the app is open, so show it here
        if ('Notification' in window && Notification.permission === 'granted' && 'serviceWorker' in navigator) {
          navigator.serviceWorker.ready.then(reg => reg.showNotification(title, { body, icon: './app-icon-192.png' })).catch(() => {});
        }
      });
    }

    const NOTIF_STORAGE_KEY = 'recknor_notifs_v1';
    const NOTIF_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
    let notificationsList = [];
    try { notificationsList = JSON.parse(localStorage.getItem(NOTIF_STORAGE_KEY) || '[]'); } catch (_) { notificationsList = []; }
    function saveNotifs() { try { localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(notificationsList)); } catch (_) {} }
    function pruneOldNotifs() {
      const cutoff = Date.now() - NOTIF_MAX_AGE_MS;
      const next = notificationsList.filter(n => !n.createdAt || n.createdAt >= cutoff);
      if (next.length !== notificationsList.length) { notificationsList = next; saveNotifs(); }
    }
    function pushNotification(type, title, body, at = Date.now()) {
      pruneOldNotifs();
      notificationsList.unshift({ id: at, type, title, body, createdAt: at, time: new Date(at).toLocaleString([], { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' }), read: false });
      saveNotifs();
      updateNotifBadge();
    }
    function updateNotifBadge() {
      pruneOldNotifs();
      const unread = notificationsList.filter(n => !n.read).length;
      const badge = document.getElementById('notifBadge'), countEl = document.getElementById('notifInboxCount');
      if (badge) { badge.textContent = unread > 9 ? '9+' : String(unread); badge.classList.toggle('hidden', unread === 0); }
      if (countEl) countEl.textContent = `${unread} new`;
    }
    function safeText(v) { return String(v || '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`); }
    function renderNotifInbox() {
      pruneOldNotifs();
      const box = document.getElementById('notifInboxList'); if (!box) return;
      const map = { success:{bg:'var(--teal-bg)',color:'var(--teal)',icon:'✓'}, warning:{bg:'var(--amber-bg)',color:'var(--amber)',icon:'!'}, error:{bg:'var(--error-bg)',color:'var(--error)',icon:'✕'}, info:{bg:'var(--blue-bg)',color:'var(--blue)',icon:'i'} };
      if (!notificationsList.length) { box.innerHTML = `<div class="py-8 text-center" style="color:var(--muted);">All caught up! No notifications.</div>`; updateNotifBadge(); return; }
      box.innerHTML = notificationsList.map((n, idx) => {
        const st = map[n.type] || map.info;
        return `<div onclick="markNotifRead(${idx})" class="p-3 rounded-xl border flex items-start gap-2.5 cursor-pointer" style="border-color:${n.read?'var(--border)':st.color}; background-color:${n.read?'transparent':'var(--input-bg)'};">
          <span class="w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0" style="background-color:${st.bg}; color:${st.color};">${st.icon}</span>
          <div class="flex-1 min-w-0">
            <div class="flex items-center justify-between gap-2"><p class="font-bold truncate">${safeText(n.title)}</p>${n.read?'':`<span class="w-2 h-2 rounded-full shrink-0" style="background-color:var(--error);"></span>`}</div>
            <p class="mt-0.5 break-words" style="color:var(--muted);">${safeText(n.body)}</p>
            <p class="text-[10px] mt-1 opacity-75" style="color:var(--muted);">${n.time}</p>
          </div>
        </div>`;
      }).join('');
      updateNotifBadge();
    }
    // Moves alerts saved by the service worker into the bell list
    async function pullNotifs() {
      if (!('caches' in window)) return;
      const box = await caches.open('reckoner-inbox');
      for (const key of await box.keys()) {
        const res = await box.match(key);
        if (!res) continue;
        const n = await res.json();
        if (await box.delete(key)) pushNotification('info', n.title, n.body, n.at);
      }
      renderNotifInbox();
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pullNotifs(); });
    setTimeout(pullNotifs, 0);

    function openNotifInbox() { pullNotifs(); renderNotifInbox(); document.getElementById('notifInboxModal').classList.remove('hidden'); }
    function closeNotifInbox() { document.getElementById('notifInboxModal').classList.add('hidden'); }
    function markNotifRead(idx) { if (notificationsList[idx]) { notificationsList[idx].read = true; saveNotifs(); renderNotifInbox(); } }
    function markAllNotifsRead() { notificationsList = []; saveNotifs(); renderNotifInbox(); showToast('success', 'Notifications Cleared', 'All notifications have been cleared.'); }
    updateNotifBadge();

    function readNotifPrefs() {
      try { return JSON.parse(localStorage.getItem('recknor_prefs') || '{}'); } catch (_) { return {}; }
    }
    const PREF_IDS = { new: 'npNew', status: 'npStatus', rates: 'npRates', security: 'npSecurity' };

    function openNotifModal() {
      const saved = readNotifPrefs();
      for (const [k, id] of Object.entries(PREF_IDS)) (document.getElementById(id) as HTMLInputElement).checked = saved[k] !== false;
      (document.getElementById('npEnabled') as HTMLInputElement).checked = saved.enabled !== false;
      document.getElementById('npRowNew').classList.toggle('hidden', !activePerms.view);
      document.getElementById('npRowSecurity').classList.toggle('hidden', !activePerms.settings);
      document.getElementById('npRowRates').classList.toggle('hidden', !!document.querySelector('.nav-item[data-tab="rates"].hidden'));
      document.getElementById('notifModal').classList.remove('hidden');
    }
    function closeNotifModal() { document.getElementById('notifModal').classList.add('hidden'); }

    document.getElementById('notifPrefsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('saveNotifBtn');
      const enabled = (document.getElementById('npEnabled') as HTMLInputElement).checked;
      const prefs: any = {};
      for (const [k, id] of Object.entries(PREF_IDS)) prefs[k] = (document.getElementById(id) as HTMLInputElement).checked;
      try { localStorage.setItem('recknor_prefs', JSON.stringify({ ...prefs, enabled })); } catch (_) {}
      if (enabled) await enablePushAlerts(btn, prefs);
      else await disablePushAlerts();
      closeNotifModal();
    });

    async function disablePushAlerts() {
      try {
        if (messaging && Notification.permission === 'granted') {
          const reg = await navigator.serviceWorker.register('./firebase-messaging-sw.js');
          const token = await messaging.getToken({ vapidKey: FIREBASE_VAPID_KEY, serviceWorkerRegistration: reg });
          await callApi('saveFcmToken', { fcmToken: token, enabled: false });
        }
        showToast('info', 'Notifications Paused', 'Push alerts paused on this device.');
      } catch (err) { showToast('error', 'Failed', err.message); }
    }

// Sends a real push from the server to this device and waits for it to arrive
    async function testMyNotification(btn) {
      const out = document.getElementById('myTestResult')!;
      const show = (text: string, ok?: boolean) => { out.textContent = text; out.style.color = ok === undefined ? 'var(--muted)' : ok ? 'var(--teal)' : 'var(--error)'; out.classList.remove('hidden'); };
      setBtnLoading(btn, true, 'Testing...');
      try {
        if (!messaging || !('serviceWorker' in navigator) || !('Notification' in window)) throw new Error('This browser does not support notifications. On iPhone, add the app to the Home Screen first.');
        if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them in browser site settings.');
        await navigator.serviceWorker.register('./firebase-messaging-sw.js');
        const reg = await navigator.serviceWorker.ready;
        const token = await messaging.getToken({ vapidKey: FIREBASE_VAPID_KEY, serviceWorkerRegistration: reg });
        if (!token) throw new Error('Could not register this device.');
        await callApi('saveFcmToken', { fcmToken: token });
        const started = Date.now();
        await callApi('testPush', { fcmToken: token });
        show('Sent. Waiting for it to arrive...');
        let got = false;
        while (!got && Date.now() - started < 20000) {
          await new Promise(r => setTimeout(r, 1000));
          got = notificationsList.some(n => n.title === 'Test Alert' && n.createdAt >= started);
        }
        if (got) show('✓ Notifications are working on this device.', true);
        else show('✕ Sent by the server but not received. Keep this screen open and try again.', false);
      } catch (err: any) { show('✕ ' + err.message, false); }
      finally { setBtnLoading(btn, false); }
    }

        // On every login: link this device to the signed-in user again, or ask them to turn alerts on
    async function syncPush() {
      if (!messaging || !('serviceWorker' in navigator) || !('Notification' in window)) return;
      const { enabled, ...prefs } = readNotifPrefs();
      if (enabled === false) return;
      if (Notification.permission === 'default') return openNotifModal();
      if (Notification.permission !== 'granted') return showToast('warning', 'Notifications Blocked', 'Allow notifications in your browser site settings.');
      try {
        await navigator.serviceWorker.register('./firebase-messaging-sw.js');
        const reg = await navigator.serviceWorker.ready;
        const token = await messaging.getToken({ vapidKey: FIREBASE_VAPID_KEY, serviceWorkerRegistration: reg });
        if (token) await callApi('saveFcmToken', { fcmToken: token, ...(Object.keys(prefs).length ? { prefs } : {}) });
      } catch (err) { console.warn('Push sync failed', err); }
    }

    async function enablePushAlerts(btn, prefs?) {
      if (!messaging || !('serviceWorker' in navigator)) return showToast('warning', 'Not Configured', 'Add your Firebase config in index.html & firebase-messaging-sw.js first.');
      setBtnLoading(btn, true, 'Enabling...');
      try {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifications are blocked. Allow them in your browser site settings.' : 'Please tap Allow on the notification popup.');
        const reg = await navigator.serviceWorker.register('./firebase-messaging-sw.js');
        const token = await messaging.getToken({ vapidKey: FIREBASE_VAPID_KEY, serviceWorkerRegistration: reg });
        if (!token) throw new Error('Could not generate push token.');
        await callApi('saveFcmToken', { fcmToken: token, prefs });
        showToast('success', 'Push Enabled', 'You will receive alerts based on your role.');
      } catch (err) { showToast('error', 'Push Failed', err.message); }
      finally { setBtnLoading(btn, false); }
    }

    document.documentElement.classList.remove('dark');
    document.getElementById('inDate').value = new Date().toISOString().split('T')[0];
    document.querySelectorAll('.copyright-year').forEach(el => el.textContent = String(new Date().getFullYear()));

    let idToken = '', sessionToken = '', activePerms: any = {}, entries = [], users = [], auditLogs = [], formStatus = 'Pending', idleMinutes = 30, idleRemainingSec = 1800, idleInterval = null;

    function toggleTheme() {
      const dark = document.documentElement.classList.toggle('dark');
      document.getElementById('appThemeBtn').textContent = dark ? '☀️' : '🌙';
    }
    document.getElementById('appThemeBtn').addEventListener('click', toggleTheme);

    function toggleSidebar(open) {
      const sb = document.getElementById('sidebar'), bd = document.getElementById('sidebarBackdrop');
      if (open) { sb.classList.remove('-translate-x-[120%]'); bd.classList.remove('hidden'); }
      else { sb.classList.add('-translate-x-[120%]'); bd.classList.add('hidden'); }
    }

    function setBtnLoading(btn: any, isLoading: boolean, loadingText?: string) {
      if (!btn) return;
      if (isLoading) {
        if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
        btn.disabled = true; btn.classList.add('opacity-75', 'cursor-wait');
        btn.innerHTML = `<span class="flex items-center justify-center gap-2"><svg class="animate-spin h-4 w-4 shrink-0" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg><span>${loadingText || 'Loading...'}</span></span>`;
      } else {
        btn.disabled = false; btn.classList.remove('opacity-75', 'cursor-wait');
        if (btn.dataset.origHtml) btn.innerHTML = btn.dataset.origHtml;
      }
    }

    function showToast(type, title, message) {
      const container = document.getElementById('toastContainer');
      const styles = {
        success: { bg: 'var(--card)', border: 'var(--teal)', badgeBg: 'var(--teal-bg)', color: 'var(--teal)', icon: '✓' },
        error:   { bg: 'var(--card)', border: 'var(--error)', badgeBg: 'var(--error-bg)', color: 'var(--error)', icon: '✕' },
        warning: { bg: 'var(--card)', border: 'var(--amber)', badgeBg: 'var(--amber-bg)', color: 'var(--amber)', icon: '!' },
        info:    { bg: 'var(--card)', border: 'var(--blue)', badgeBg: 'var(--blue-bg)', color: 'var(--blue)', icon: 'i' }
      };
      const st = styles[type] || styles.info;
      const toast = document.createElement('div');
      toast.className = 'toast-enter pointer-events-auto rounded-2xl border-[1.5px] border-b-[5px] p-3.5 shadow-2xl flex items-start gap-3';
      toast.style.backgroundColor = st.bg; toast.style.borderColor = st.border;
      toast.innerHTML = `<span class="w-7 h-7 rounded-xl flex items-center justify-center font-bold text-sm shrink-0" style="background-color:${st.badgeBg}; color:${st.color};">${st.icon}</span><div class="flex-1 min-w-0"><p class="text-xs font-bold" style="color:${st.color};">${title}</p><p class="text-xs mt-0.5 break-words">${message}</p></div><button type="button" class="text-xs font-bold opacity-60 cursor-pointer px-1">✕</button>`;
      const remove = () => { toast.classList.add('toast-exit'); setTimeout(() => toast.remove(), 240); };
      toast.querySelector('button').addEventListener('click', remove);
      container.appendChild(toast);
      setTimeout(remove, 4000);
    }

    let pendingConfirmAction = null;
    function openConfirm(title, message, onConfirm) {
      document.getElementById('confirmTitle').textContent = title; document.getElementById('confirmMsg').textContent = message;
      pendingConfirmAction = onConfirm; document.getElementById('confirmModal').classList.remove('hidden');
    }
    function closeConfirm() { document.getElementById('confirmModal').classList.add('hidden'); pendingConfirmAction = null; }
    document.getElementById('confirmCancelBtn').addEventListener('click', closeConfirm);
    document.getElementById('confirmOkBtn').addEventListener('click', async () => {
      if (!pendingConfirmAction) return;
      const okBtn = document.getElementById('confirmOkBtn'); setBtnLoading(okBtn, true, 'Working...');
      try { await pendingConfirmAction(); } finally { setBtnLoading(okBtn, false); closeConfirm(); }
    });

    async function callApi(action: string, payload: any = {}) {
      const res = await fetch(SCRIPT_URL, { method: 'POST', body: JSON.stringify({ action, idToken, sessionToken, me: activePerms.email, ...payload }) });
      const data = await res.json();
      if (!data.ok) {
        const msg = data.error || 'Server error';
        if ((msg === 'Please sign in again.' || msg.startsWith('Your account is currently suspended') || msg === 'This Gmail is not allowed.') && sessionToken) { showToast('warning', 'Session Ended', msg); endSession(); doLogout(); }
        if (msg.startsWith('SESSION_REPLACED') || msg.startsWith('SESSION_EXPIRED')) { showToast('warning', 'Session Ended', msg.replace(/^SESSION_\w+:\s*/, '')); doLogout(); }
        throw new Error(msg);
      }
      return data;
    }

    window.onload = () => {
      if (typeof google !== 'undefined' && google.accounts) {
        google.accounts.id.initialize({ client_id: CLIENT_ID, callback: handleCredentialResponse });
        google.accounts.id.renderButton(document.getElementById('gsiBtnWrap'), { theme: 'outline', size: 'large', width: 320, text: 'signin_with', shape: 'rectangular' });
      }
    };
    async function handleCredentialResponse(response) { idToken = response.credential; await attemptLogin(false); }

    // A random ID kept in this browser, so signing in again here is not treated as another device
    function getDeviceId() {
      try {
        let id = localStorage.getItem('reckoner_device');
        if (!id) { id = `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`; localStorage.setItem('reckoner_device', id); }
        return id;
      } catch (_) { return ''; }
    }

    // The installed Android / iPhone app stays signed in until Sign out. Browsers keep auto-logout.
    const KEEP_KEY = 'reckoner_keep';
    function isInstalledApp() { return window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true; }
    function showApp() {
      document.getElementById('logoStage').classList.add('is-open');
      setTimeout(() => { document.getElementById('loginView').classList.add('hidden'); document.getElementById('appView').classList.remove('hidden'); setupRoleUI(); startIdleWatcher(); }, 280);
    }
    async function resumeSession() {
      let saved: any = null;
      try { saved = JSON.parse(localStorage.getItem(KEEP_KEY) || 'null'); } catch (_) {}
      if (!saved || !isInstalledApp()) return;
      sessionToken = saved.sessionToken; activePerms = { email: saved.email };
      try {
        const data = await callApi('resume');
        activePerms = data.user; idleMinutes = data.idleMinutes || 30; forceLock = Boolean(data.forceLock);
        let last = 0;
        try { last = Number(localStorage.getItem(ACTIVE_KEY)) || 0; } catch (_) {}
        // With Auto-Lock on, time spent with the app closed counts as idle
        if (lockOn() && Date.now() - last > idleMinutes * 60000) { endSession(); doLogout(); return; }
        showApp();
      } catch (err) {
        // Keep the saved sign-in if the phone was only offline
        if (sessionToken) { sessionToken = ''; activePerms = {}; showToast('warning', 'Could Not Connect', 'Check your internet and reopen the app.'); }
      }
    }

    async function attemptLogin(forceLogin) {
      const errBox = document.getElementById('loginError'), errMsg = document.getElementById('loginErrMsg'), loader = document.getElementById('gsiLoading');
      errBox.classList.add('hidden'); loader.classList.remove('hidden');
      try {
        const data = await callApi('login', { forceLogin, deviceId: getDeviceId(), keep: isInstalledApp() });
        activePerms = data.user; sessionToken = data.sessionToken; idleMinutes = data.idleMinutes || 30; forceLock = Boolean(data.forceLock);
        if (isInstalledApp()) try { localStorage.setItem(KEEP_KEY, JSON.stringify({ email: activePerms.email, sessionToken })); } catch (_) {}
        showApp();
      } catch (err) {
        if (err.message.startsWith('ACTIVE_OTHER_DEVICE')) document.getElementById('deviceModal').classList.remove('hidden');
        else { errMsg.textContent = err.message; errBox.classList.remove('hidden'); showToast('error', 'Login Blocked', err.message); }
      } finally { loader.classList.add('hidden'); }
    }

    document.getElementById('devCancelBtn').addEventListener('click', () => document.getElementById('deviceModal').classList.add('hidden'));
    document.getElementById('devForceBtn').addEventListener('click', async () => {
      const btn = document.getElementById('devForceBtn'); setBtnLoading(btn, true, 'Switching...');
      document.getElementById('deviceModal').classList.add('hidden'); await attemptLogin(true); setBtnLoading(btn, false);
    });

    let lastActivity = Date.now(), forceLock = false, lockPolicy = { all: false, users: [] as string[] };
    const LOCK_KEY = 'reckoner_autolock', ACTIVE_KEY = 'reckoner_active';
    // The installed app and admins can choose. The app starts Off and the browser starts On.
    function canChooseLock() { return isInstalledApp() || Boolean(activePerms.settings); }
    function myLockChoice() {
      let v: string | null = null;
      try { v = localStorage.getItem(LOCK_KEY); } catch (_) {}
      return v || (isInstalledApp() ? 'off' : 'on');
    }
    function lockOn() { return forceLock || !canChooseLock() || myLockChoice() === 'on'; }
    let savedActivityAt = 0;
    function markActive() {
      lastActivity = Date.now();
      if (!sessionToken || lastActivity - savedActivityAt < 5000) return;
      savedActivityAt = lastActivity;
      try { localStorage.setItem(ACTIVE_KEY, String(lastActivity)); } catch (_) {}
    }
    // A browser admin with Auto-Lock off must not be dropped when the 1-hour Google token ends
    function syncKeep() {
      if (!isInstalledApp() && activePerms.settings) callApi('setKeep', { keep: !lockOn() }).catch(() => {});
    }
    function renderLock() {
      const btn = document.getElementById('autoLockBtn');
      btn.classList.toggle('hidden', !canChooseLock());
      btn.textContent = forceLock ? 'Auto-Lock: ON (set by admin)' : `Auto-Lock: ${lockOn() ? 'ON' : 'OFF'} (tap to change)`;
      if (!lockOn()) document.getElementById('idleCountdown').textContent = 'Off';
    }
    function setForceLock(value) {
      if (Boolean(value) === forceLock) return renderLock();
      forceLock = Boolean(value); markActive(); renderLock(); syncKeep();
    }
    document.getElementById('autoLockBtn').addEventListener('click', () => {
      if (forceLock) return showToast('info', 'Auto-Lock', 'An admin has turned Auto-Lock on.');
      try { localStorage.setItem(LOCK_KEY, lockOn() ? 'off' : 'on'); } catch (_) { return showToast('error', 'Auto-Lock', 'This browser cannot save the setting.'); }
      markActive(); renderLock(); syncKeep();
    });
    // Frees the server session. Works even after the Google token has expired.
    function endSession() {
      if (!sessionToken) return;
      fetch(SCRIPT_URL, { method: 'POST', keepalive: true, body: JSON.stringify({ action: 'logout', email: activePerms.email, sessionToken }) }).catch(() => {});
    }
    // Uses the clock, so it stays correct after the tab or computer sleeps
    function checkIdle() {
      if (!sessionToken || document.getElementById('appView').classList.contains('hidden')) return false;
      if (!lockOn()) { lastActivity = Date.now(); document.getElementById('idleCountdown').textContent = 'Off'; return false; }
      idleRemainingSec = Math.max(0, Math.ceil(idleMinutes * 60 - (Date.now() - lastActivity) / 1000));
      document.getElementById('idleCountdown').textContent = `${String(Math.floor(idleRemainingSec/60)).padStart(2,'0')}:${String(idleRemainingSec%60).padStart(2,'0')}`;
      if (idleRemainingSec > 0) return false;
      endSession(); doLogout();
      return true;
    }
    function resetIdleTimer() { if (!checkIdle()) markActive(); }
    ['click', 'keydown', 'mousemove', 'touchstart', 'scroll'].forEach(evt => document.addEventListener(evt, resetIdleTimer, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkIdle(); });
    function startIdleWatcher() {
      savedActivityAt = 0; markActive(); if (idleInterval) clearInterval(idleInterval);
      idleInterval = setInterval(checkIdle, 1000);
    }

    function doLogout() {
      if (!sessionToken) return;
      sessionToken = ''; forceLock = false;
      try { localStorage.removeItem(KEEP_KEY); } catch (_) {}
      if (idleInterval) clearInterval(idleInterval);
      document.querySelectorAll('[id$="Modal"]').forEach(el => el.classList.add('hidden'));
      stopAreaRates();
      const appEl = document.getElementById('appView'), loginEl = document.getElementById('loginView');
      appEl.style.transition = 'opacity 0.28s ease, transform 0.28s ease'; appEl.style.opacity = '0'; appEl.style.transform = 'scale(0.98)';
      setTimeout(() => {
        appEl.classList.add('hidden'); appEl.style.opacity = ''; appEl.style.transform = '';
        document.getElementById('logoStage').classList.remove('is-open'); loginEl.classList.remove('hidden');
        idToken = ''; activePerms = {}; entries = [];
        showToast('info', 'Signed Out', 'You have been signed out safely.');
      }, 280);
    }
    document.getElementById('logoutBtn').addEventListener('click', () => {
      openConfirm('Confirm Sign Out', 'Are you sure you want to sign out of Application Tracker?', async () => { endSession(); doLogout(); });
    });

    async function setupRoleUI() {
      document.getElementById('userEmailBadge').textContent = activePerms.email;
      document.getElementById('userRoleBadge').textContent = activePerms.role;
      document.getElementById('mobileRoleTag').textContent = activePerms.role;
      document.querySelectorAll('.nav-item').forEach(btn => {
        const t = btn.dataset.tab; let show = false;
        if (t === 'dashboard' || t === 'entries') show = activePerms.view;
        if (t === 'new') show = activePerms.add;
        if (t === 'rates') show = false; // shown by checkRatesAccess
        if (t === 'tools') show = activePerms.exp || activePerms.imp;
        if (t === 'audit' || t === 'settings') show = activePerms.settings;
        btn.classList.toggle('hidden', !show);
      });
      document.getElementById('exportCard').classList.toggle('hidden', !activePerms.exp);
      document.getElementById('importCard').classList.toggle('hidden', !activePerms.imp);
      document.getElementById('rangeDelBtn').classList.toggle('hidden', !activePerms.del);
      document.getElementById('dashAddBtn').classList.toggle('hidden', !activePerms.add);
      document.getElementById('entriesAddBtn').classList.toggle('hidden', !activePerms.add);
      switchTab(activePerms.view ? 'dashboard' : 'new');
      renderLock(); if (!lockOn()) syncKeep();
      syncPush();
      checkRatesAccess();
      if (activePerms.view) await loadEntries();
      if (activePerms.settings) { await loadUsers(); await loadAudit(); await loadSecuritySettings(); }
    }

    function switchTab(tab) {
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
      document.getElementById('tab-' + tab).classList.remove('hidden');
      document.querySelectorAll('.nav-item').forEach(b => { const active = b.dataset.tab === tab; b.style.backgroundColor = active ? 'var(--teal)' : 'transparent'; b.style.color = active ? '#FFFFFF' : 'var(--text)'; });
      toggleSidebar(false);
      if (tab === 'rates') startAreaRates(); else stopAreaRates();
    }
    // Web app URL of the Apps Script attached to the rates sheet
    const RATES_URL = 'https://script.google.com/macros/s/AKfycbwisH_jom5xj89ojalHQpRIcpZawr8MU_VHm6CTZkDPghNrdkb5YH0wRazKcfnZTJtW/exec';
    async function ratesApi(action: string, payload: any = {}) {
      const res = await fetch(RATES_URL, { method: 'POST', body: JSON.stringify({ action, idToken, sessionToken, email: activePerms.email, ...payload }) });
      const data = await res.json();
      return data;
    }
    initAreaRates(ratesApi, () => Boolean(activePerms.edit));
    async function checkRatesAccess() {
      if (!activePerms.view) return;
      let allowed = true;
      try { const r = await ratesApi('myAccess'); if (r.ok) allowed = r.allowed !== false; } catch (_) {}
      document.querySelector('.nav-item[data-tab="rates"]').classList.toggle('hidden', !allowed || !activePerms.view);
    }
    document.querySelectorAll('.nav-item').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

    async function loadEntries(btn?: any) {
      if (btn) setBtnLoading(btn, true, 'Loading...');
      try { const data = await callApi('listEntries'); setForceLock(data.forceLock); entries = data.entries || []; names = data.names || {}; document.getElementById('userEmailBadge').textContent = names[activePerms.email] || activePerms.email; renderDashboard(); renderEntries(); }
      catch (err) { showToast('error', 'Load Failed', err.message); }
      finally { if (btn) setBtnLoading(btn, false); }
    }
    function syncBankDropdowns() {
      const banks = [...new Set(entries.map(e => e.bank).filter(Boolean))].sort();
      ['dashBank', 'fBank'].forEach(id => { const el = document.getElementById(id), cur = el.value; el.innerHTML = '<option value="">All Banks</option>' + banks.map(b => `<option value="${b}">${b}</option>`).join(''); if (banks.includes(cur)) el.value = cur; });
    }
    function renderDashboard() {
      syncBankDropdowns();
      const years = [...new Set(entries.map(e => e.date.slice(0, 4)).filter(Boolean))].sort().reverse();
      if (!years.length) years.push(String(new Date().getFullYear()));
      const yearSel = document.getElementById('dashYear'), prevYear = yearSel.value || years[0];
      yearSel.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
      if (years.includes(prevYear)) yearSel.value = prevYear;
      const selYear = yearSel.value; document.getElementById('lblYear').textContent = selYear;
      const pFilter = document.getElementById('dashPeriod').value, bFilter = document.getElementById('dashBank').value, sFilter = document.getElementById('dashStatus').value;
      const nowD = new Date(), thisMonthStr = nowD.toISOString().slice(0, 7), weekAgoD = new Date(nowD); weekAgoD.setDate(nowD.getDate() - 7);
      const weekStrD = weekAgoD.toISOString().slice(0, 10);
      const dashEntries = entries.filter(e => (!bFilter || e.bank === bFilter) && (!sFilter || e.status === sFilter) && (pFilter !== 'week' || e.date >= weekStrD) && (pFilter !== 'month' || e.date.slice(0,7) === thisMonthStr) && (pFilter !== 'year' || e.date.slice(0,4) === selYear));
      const pCnt = dashEntries.filter(e => e.status === 'Pending').length, aCnt = dashEntries.filter(e => e.status === 'Active').length, uCnt = dashEntries.filter(e => e.status === 'Updated').length, totCnt = dashEntries.length;
      document.getElementById('kpiTotal').textContent = String(totCnt); document.getElementById('kpiPending').textContent = String(pCnt); document.getElementById('kpiActive').textContent = String(aCnt); document.getElementById('kpiUpdated').textContent = String(uCnt);
      document.getElementById('pieTotal').textContent = String(totCnt);
      const pieEl = document.getElementById('pieChart');
      if (!totCnt) pieEl.style.background = 'var(--border)';
      else { const pPct = (pCnt/totCnt)*100, aPct = pPct + (aCnt/totCnt)*100; pieEl.style.background = `conic-gradient(var(--amber) 0% ${pPct}%, var(--teal) ${pPct}% ${aPct}%, var(--blue) ${aPct}% 100%)`; }
      document.getElementById('pieLegend').innerHTML = [{label:'Pending',cnt:pCnt,col:'var(--amber)'},{label:'Active',cnt:aCnt,col:'var(--teal)'},{label:'Updated',cnt:uCnt,col:'var(--blue)'}].map(item => `<div class="flex items-center justify-between"><span class="flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full" style="background-color:${item.col};"></span>${item.label}</span><span class="font-bold">${item.cnt} (${totCnt ? Math.round((item.cnt/totCnt)*100) : 0}%)</span></div>`).join('');
      const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], mCounts = Array(12).fill(0);
      dashEntries.filter(e => e.date.startsWith(selYear)).forEach(e => { const m = parseInt(e.date.slice(5,7), 10)-1; if (m>=0 && m<12) mCounts[m]++; });
      const maxM = Math.max(1, ...mCounts);
      document.getElementById('monthlyChart').innerHTML = months.map((m,i) => `<div class="flex-1 flex flex-col items-center justify-end gap-1 h-full"><span class="text-[11px] font-bold">${mCounts[i]||''}</span><div class="bar-fill w-full rounded-t-md" style="height:${Math.max(4,Math.round((mCounts[i]/maxM)*120))}px;background-color:var(--teal);opacity:${mCounts[i]?1:0.2};"></div><span class="text-[10px]" style="color:var(--muted);">${m}</span></div>`).join('');
      const weekRows = [];
      for (let w=0; w<4; w++) { const end=new Date(nowD); end.setDate(nowD.getDate()-w*7); const start=new Date(end); start.setDate(end.getDate()-6); weekRows.push({ label: w===0?'This Week':`${w}w ago`, cnt: dashEntries.filter(e => e.date>=start.toISOString().slice(0,10) && e.date<=end.toISOString().slice(0,10)).length }); }
      const maxW = Math.max(1, ...weekRows.map(x=>x.cnt));
      document.getElementById('weeklyChart').innerHTML = weekRows.map(w => `<div class="flex items-center gap-2 text-xs"><span class="w-20 font-medium">${w.label}</span><div class="flex-1 h-3 rounded-full overflow-hidden" style="background-color:var(--input-bg);"><div class="bar-fill h-full rounded-full" style="width:${(w.cnt/maxW)*100}%;background-color:var(--teal);"></div></div><span class="w-6 text-right font-bold">${w.cnt}</span></div>`).join('');
      const bankMap = {}; dashEntries.forEach(e => { bankMap[e.bank] = (bankMap[e.bank]||0)+1; });
      document.getElementById('bankList').innerHTML = Object.entries(bankMap).sort((a,b)=>Number(b[1])-Number(a[1])).map(([b,c])=>`<span class="px-2.5 py-1 rounded-md text-xs font-semibold border" style="border-color:var(--border);background-color:var(--input-bg);">${b}: <strong>${c}</strong></span>`).join('');
      document.getElementById('yearlyList').innerHTML = years.map(y=>`<span class="px-2.5 py-1 rounded-md text-xs font-semibold border" style="border-color:var(--border);background-color:var(--input-bg);">${y}: <strong>${dashEntries.filter(e=>e.date.startsWith(y)).length}</strong></span>`).join('');
      const overdue = entries.filter(e => e.status === 'Pending' && e.date < weekStrD), ovCard = document.getElementById('overdueCard');
      if (overdue.length) { ovCard.classList.remove('hidden'); document.getElementById('overdueText').textContent = `${overdue.length} application${overdue.length>1?'s have':' has'} been Pending for more than 7 days (${overdue.slice(0,3).map(x=>x.appNo).join(', ')}).`; } else ovCard.classList.add('hidden');
    }
    ['dashPeriod','dashYear','dashBank','dashStatus'].forEach(id => document.getElementById(id).addEventListener('change', renderDashboard));
    function jumpToOverdue() { document.getElementById('fStatus').value='Pending'; document.getElementById('fPeriod').value='all'; renderEntries(); switchTab('entries'); }

    function getFilteredEntries() {
      const q = document.getElementById('fSearch').value.trim().toLowerCase(), bk = document.getElementById('fBank').value, st = document.getElementById('fStatus').value, per = document.getElementById('fPeriod').value, fromD = document.getElementById('fFrom').value, toD = document.getElementById('fTo').value;
      const now = new Date(), todayStr = now.toISOString().slice(0,10), weekAgo = new Date(now); weekAgo.setDate(now.getDate()-7);
      const weekStr = weekAgo.toISOString().slice(0,10);
      return entries.map((e,idx)=>({...e,idx})).filter(e => (!q || `${e.appNo} ${e.cust} ${e.bank} ${e.addr} ${e.remarks}`.toLowerCase().includes(q)) && (!bk || e.bank===bk) && (!st || e.status===st) && (per!=='week' || e.date>=weekStr) && (per!=='month' || e.date.slice(0,7)===todayStr.slice(0,7)) && (per!=='year' || e.date.slice(0,4)===todayStr.slice(0,4)) && (!fromD || e.date>=fromD) && (!toD || e.date<=toD));
    }
    function statusBadge(s) {
      const map = { Pending:'background-color:var(--amber-bg);color:var(--amber);', Active:'background-color:var(--teal-bg);color:var(--teal);', Updated:'background-color:var(--blue-bg);color:var(--blue);' };
      return `<span class="px-2 py-0.5 rounded-full text-xs font-bold" style="${map[s]||''}">${s}</span>`;
    }
    function renderEntries() {
      const list = getFilteredEntries(); document.getElementById('entriesCount').textContent = `Showing ${list.length} of ${entries.length} entries`;
      const tbody = document.getElementById('entriesBody');
      if (!list.length) { tbody.innerHTML = `<tr><td colspan="8" class="px-4 py-8 text-center text-sm" style="color:var(--muted);">No matching entries found.</td></tr>`; return; }
      tbody.innerHTML = list.map((e,i) => `<tr><td class="px-3 py-2.5 font-semibold">${i+1}</td><td class="px-3 py-2.5 font-mono text-xs font-bold">${e.appNo}</td><td class="px-3 py-2.5 font-medium">${e.cust}</td><td class="px-3 py-2.5">${e.bank}</td><td class="px-3 py-2.5 whitespace-nowrap text-xs">${e.date}</td><td class="px-3 py-2.5">${activePerms.edit?`<select onchange="quickStatus(${e.idx},this.value)" class="at-input px-2 py-1 text-xs font-bold cursor-pointer"><option ${e.status==='Pending'?'selected':''}>Pending</option><option ${e.status==='Active'?'selected':''}>Active</option><option ${e.status==='Updated'?'selected':''}>Updated</option></select>`:statusBadge(e.status)}</td><td class="px-3 py-2.5 text-[11px]" style="color:var(--muted);"><div>By: ${who(e.addedBy)||'—'}</div>${e.updatedBy?`<div>Ed: ${who(e.updatedBy)}</div>`:''}</td><td class="px-3 py-2.5 text-right whitespace-nowrap space-x-2"><button onclick="openViewEntry(${e.idx})" class="text-xs font-bold underline cursor-pointer" style="color:var(--blue);">View</button><button onclick="openReceipt(${e.idx})" class="text-xs font-bold underline cursor-pointer" style="color:var(--muted);">Print</button>${activePerms.edit?`<button onclick="openEdit(${e.idx})" class="text-xs font-bold underline cursor-pointer" style="color:var(--teal);">Edit</button>`:''}${activePerms.del?`<button onclick="deleteOne(${e.idx})" class="text-xs font-bold underline cursor-pointer" style="color:var(--error);">Delete</button>`:''}</td></tr>`).join('');
    }
    ['fSearch','fBank','fStatus','fPeriod','fFrom','fTo'].forEach(id => { document.getElementById(id).addEventListener('input', renderEntries); document.getElementById(id).addEventListener('change', renderEntries); });
    document.getElementById('clearFiltersBtn').addEventListener('click', () => { ['fSearch','fBank','fStatus','fFrom','fTo'].forEach(id => document.getElementById(id).value=''); document.getElementById('fPeriod').value='all'; renderEntries(); });

    async function quickStatus(idx, newStatus) {
      const item = entries[idx];
      try { await callApi('quickStatus', { rowNumber: item.rowNumber, status: newStatus }); item.status = newStatus; item.updatedBy = activePerms.email; renderDashboard(); renderEntries(); showToast('success', 'Status Updated', `${item.appNo} marked as ${newStatus}.`); }
      catch (err) { showToast('error', 'Update Failed', err.message); renderEntries(); }
    }
    document.querySelectorAll('.status-pill').forEach(btn => { btn.addEventListener('click', () => { formStatus = btn.dataset.status; document.querySelectorAll('.status-pill').forEach(b => { b.dataset.selected = b===btn?'true':'false'; b.classList.remove('is-flipping'); }); void btn.offsetWidth; btn.classList.add('is-flipping'); }); });

    document.getElementById('entryForm').addEventListener('submit', async (e) => {
      e.preventDefault(); const saveBtn = document.getElementById('saveEntryBtn'), alertBox = document.getElementById('formAlert'); alertBox.classList.add('hidden');
      const row = [document.getElementById('inAppNo').value.trim(), document.getElementById('inCust').value.trim(), document.getElementById('inAddr').value.trim(), document.getElementById('inBank').value.trim(), document.getElementById('inDate').value, formStatus, document.getElementById('inRemarks').value.trim()];
      setBtnLoading(saveBtn, true, 'Saving...');
      try {
        await callApi('addEntry', { entry: row }); showToast('success', 'Entry Saved', `${row[0]} saved to Google Sheet.`);
        const stamp = document.getElementById('rubberStamp'); stamp.classList.remove('is-stamped','is-fading'); void stamp.offsetWidth; stamp.classList.add('is-stamped');
        setTimeout(() => { stamp.classList.add('is-fading'); setTimeout(() => stamp.classList.remove('is-stamped','is-fading'), 300); }, 900);
        e.target.reset(); document.getElementById('inDate').value = new Date().toISOString().split('T')[0]; document.querySelector('.status-pill[data-status="Pending"]').click();
        if (activePerms.view) await loadEntries();
      } catch (err) { alertBox.textContent=err.message; alertBox.style.backgroundColor='var(--error-bg)'; alertBox.style.borderColor='var(--error)'; alertBox.style.color='var(--error)'; alertBox.classList.remove('hidden'); showToast('error', 'Save Failed', err.message); }
      finally { setBtnLoading(saveBtn, false); }
    });

    function openEdit(idx) { const item = entries[idx]; document.getElementById('edRowNumber').value=item.rowNumber; document.getElementById('edAppNo').value=item.appNo; document.getElementById('edCust').value=item.cust; document.getElementById('edAddr').value=item.addr; document.getElementById('edBank').value=item.bank; document.getElementById('edDate').value=item.date; document.getElementById('edStatus').value=item.status; document.getElementById('edRemarks').value=item.remarks; document.getElementById('editModal').classList.remove('hidden'); }
    function closeEdit() { document.getElementById('editModal').classList.add('hidden'); }
    document.getElementById('editForm').addEventListener('submit', async (e) => {
      e.preventDefault(); const editBtn = document.getElementById('editSaveBtn'), rowNumber = Number(document.getElementById('edRowNumber').value);
      const row = [document.getElementById('edAppNo').value.trim(), document.getElementById('edCust').value.trim(), document.getElementById('edAddr').value.trim(), document.getElementById('edBank').value.trim(), document.getElementById('edDate').value, document.getElementById('edStatus').value, document.getElementById('edRemarks').value.trim()];
      setBtnLoading(editBtn, true, 'Updating...');
      try { await callApi('updateEntry', { rowNumber, entry: row }); closeEdit(); await loadEntries(); showToast('success', 'Entry Updated', `${row[0]} has been updated.`); }
      catch (err) { showToast('error', 'Update Failed', err.message); }
      finally { setBtnLoading(editBtn, false); }
    });
    function deleteOne(idx) { const item = entries[idx]; openConfirm('Delete Application', `Delete ${item.appNo} (${item.cust})? This cannot be undone.`, async () => { await callApi('deleteEntry', { rowNumber: item.rowNumber }); await loadEntries(); showToast('warning', 'Entry Deleted', `${item.appNo} was removed.`); }); }

    function openViewEntry(idx) {
      const e = entries[idx];
      document.getElementById('viewEntryTitle').textContent = e.appNo;
      document.getElementById('viewEntryBody').innerHTML = `<div class="flex justify-between gap-3 py-1.5 border-b" style="border-color:var(--border);"><span style="color:var(--muted);">Customer Name</span><strong class="text-right">${e.cust}</strong></div><div class="flex justify-between gap-3 py-1.5 border-b" style="border-color:var(--border);"><span style="color:var(--muted);">Property Address</span><strong class="text-right max-w-[60%] break-words">${e.addr||'—'}</strong></div><div class="flex justify-between gap-3 py-1.5 border-b" style="border-color:var(--border);"><span style="color:var(--muted);">Bank Name</span><strong class="text-right">${e.bank}</strong></div><div class="flex justify-between gap-3 py-1.5 border-b" style="border-color:var(--border);"><span style="color:var(--muted);">Date of Request</span><strong>${e.date}</strong></div><div class="flex justify-between gap-3 py-1.5 border-b items-center" style="border-color:var(--border);"><span style="color:var(--muted);">Status</span>${statusBadge(e.status)}</div><div class="p-3 rounded-xl border" style="background-color:var(--input-bg);border-color:var(--border);"><p class="text-[10px] font-bold uppercase tracking-wider mb-1" style="color:var(--teal);">Remarks</p><p class="break-words">${e.remarks||'No remarks added.'}</p></div><div class="p-3 rounded-xl border space-y-1.5" style="background-color:var(--input-bg);border-color:var(--border);"><div class="flex justify-between gap-2"><span style="color:var(--muted);">Added By</span><strong class="truncate">${who(e.addedBy)||'—'}</strong></div><div class="flex justify-between gap-2"><span style="color:var(--muted);">Last Changed By</span><strong class="truncate">${who(e.updatedBy)||'No changes yet'}</strong></div></div>`;
      document.getElementById('viewEntryRatesBtn')?.remove();
      if (!document.querySelector('.nav-item[data-tab="rates"]').classList.contains('hidden')) {
        const rates = Object.assign(document.createElement('button'), { id: 'viewEntryRatesBtn', type: 'button', textContent: 'Nearby Rates', className: 'flex-1 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer' });
        rates.onclick = () => { closeViewEntry(); switchTab('rates'); ratesNear(e.addr); };
        document.getElementById('viewEntryPrintBtn').before(rates);
      }
      document.getElementById('viewEntryPrintBtn').onclick = () => { closeViewEntry(); openReceipt(idx); };
      document.getElementById('viewEntryModal').classList.remove('hidden');
    }
    function closeViewEntry() { document.getElementById('viewEntryModal').classList.add('hidden'); }

    function openReceipt(idx) {
      const e = entries[idx];
      document.getElementById('receiptBody').innerHTML = `<div class="flex justify-between py-1 border-b" style="border-color:var(--border);"><span>Application No</span><strong class="font-mono">${e.appNo}</strong></div><div class="flex justify-between py-1 border-b" style="border-color:var(--border);"><span>Customer Name</span><strong>${e.cust}</strong></div><div class="flex justify-between py-1 border-b" style="border-color:var(--border);"><span>Property Address</span><strong class="text-right max-w-[60%]">${e.addr||'—'}</strong></div><div class="flex justify-between py-1 border-b" style="border-color:var(--border);"><span>Bank Name</span><strong>${e.bank}</strong></div><div class="flex justify-between py-1 border-b" style="border-color:var(--border);"><span>Date of Request</span><strong>${e.date}</strong></div><div class="flex justify-between py-1 border-b" style="border-color:var(--border);"><span>Status</span><strong>${e.status}</strong></div><div class="flex justify-between py-1 border-b" style="border-color:var(--border);"><span>Remarks</span><strong>${e.remarks||'—'}</strong></div><div class="flex justify-between py-1 text-[11px]" style="color:var(--muted);"><span>Added By</span><span>${who(e.addedBy)||'—'}</span></div>`;
      document.getElementById('receiptModal').classList.remove('hidden');
    }
    function printReceipt() {
      const rows = [...document.getElementById('receiptBody').children].map(line => [...line.children].map(part => part.textContent.trim()));
      printDoc('Application Receipt', [], rows);
    }
    function closeReceipt() { document.getElementById('receiptModal').classList.add('hidden'); }
    function openSummaryModal() {
      const total = entries.length, p = entries.filter(x=>x.status==='Pending').length, a = entries.filter(x=>x.status==='Active').length, u = entries.filter(x=>x.status==='Updated').length;
      const banks = {}; entries.forEach(x => { banks[x.bank] = (banks[x.bank]||0)+1; });
      document.getElementById('summaryText').textContent = `RECKONER TECHNICAL SERVICES PRIVATE LIMITED\nSummary (${new Date().toISOString().slice(0,10)})\nTotal: ${total} | Pending: ${p} | Active: ${a} | Updated: ${u}\n\nBanks:\n${Object.entries(banks).map(([b,c])=>`- ${b}: ${c}`).join('\n')}`;
      document.getElementById('summaryModal').classList.remove('hidden');
    }
    function closeSummaryModal() { document.getElementById('summaryModal').classList.add('hidden'); }
    function copySummary() { navigator.clipboard?.writeText(document.getElementById('summaryText').textContent); showToast('success', 'Copied', 'Summary copied to clipboard.'); }

    function xmlEscape(v) { return String(v||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
    function buildExcelWorkbook(headers, rowArrays) {
      const makeRow = (arr, isHead) => '<Row>' + arr.map(val => `<Cell${isHead?' ss:StyleID="hdr"':''}><Data ss:Type="String">${xmlEscape(val)}</Data></Cell>`).join('') + '</Row>';
      return `<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n<Styles><Style ss:ID="hdr"><Font ss:Bold="1"/><Interior ss:Color="#FDF5DC" ss:Pattern="Solid"/></Style></Styles>\n<Worksheet ss:Name="Applications"><Table>\n${makeRow(headers,true)}\n${rowArrays.map(r=>makeRow(r,false)).join('\n')}\n</Table></Worksheet></Workbook>`;
    }
    async function downloadExcel(list, filename) {
      if (!list.length) return showToast('warning', 'No Data', 'No entries found for export.');
      const header = ['Serial No','Application No','Customer Name','Property Address','Bank Name','Date of Request','Status','Remarks','Added By','Updated By'];
      const rows = list.map((r,i) => [i+1, r.appNo, r.cust, r.addr, r.bank, r.date, r.status, r.remarks, r.addedBy||'', r.updatedBy||'']);
      filename = filename.replace(/\.xls$/, '.xlsx');
      try { await excelFile(filename, 'Applications', header, rows); }
      catch (_) { return showToast('error', 'Export Failed', 'Check your internet and try again.'); }
      try { await callApi('logExport', { details: `${filename} (${list.length} rows)` }); } catch (_) {}
      showToast('success', 'Excel Export Ready', `Downloaded ${list.length} rows (${filename}).`);
    }
    function downloadDemoImport() {
      const xml = buildExcelWorkbook(['Application No','Customer Name','Property Address','Bank Name','Date of Request','Status','Remarks'], [['APP-2001','Demo Customer 1','10 Sample Road, Pune','SBI','2026-12-30','Pending','Docs received'],['APP-2002','Demo Customer 2','25 Market Street, Thane','HDFC','2026-12-30','Active','Valuation scheduled']]);
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' })); a.download = 'Reckoner_Demo_Import.xls'; a.click();
      showToast('info', 'Demo Sheet Downloaded', 'Edit Reckoner_Demo_Import.xls and upload to import.');
    }
    function exportExcel(filter) { downloadExcel(filter==='all' ? entries : entries.filter(e=>e.status===filter), `Reckoner_${filter}.xls`); }
    function exportRange() { const f=document.getElementById('toolFrom').value, t=document.getElementById('toolTo').value; if(!f||!t) return showToast('warning','Missing Dates','Please select From and To dates.'); downloadExcel(entries.filter(e=>e.date>=f&&e.date<=t), `Reckoner_${f}_to_${t}.xls`); }
    function deleteRange() { const f=document.getElementById('toolFrom').value, t=document.getElementById('toolTo').value; if(!f||!t) return showToast('warning','Missing Dates','Please select From and To dates.'); openConfirm('Delete by Date Range', `Permanently delete entries from ${f} to ${t}?`, async () => { const res = await callApi('deleteRange', { fromDate: f, toDate: t }); await loadEntries(); showToast('warning', 'Range Deleted', `Deleted ${res.deleted} entries.`); }); }
    document.getElementById('csvImportInput').addEventListener('change', (e) => {
      const file = e.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const text = String(reader.result || '');
        let parsedRows = [];
        if (text.trim().startsWith('<?xml') || text.includes('<Workbook')) {
          const doc = new DOMParser().parseFromString(text, 'text/xml');
          parsedRows = [...doc.querySelectorAll('Row')].slice(1).map(r => [...r.querySelectorAll('Data')].map(d => d.textContent.trim()));
        } else {
          parsedRows = text.split(/\r?\n/).filter(Boolean).slice(1).map(l => l.split(',').map(c => c.replace(/^"|"$/g, '').trim()));
        }
        try { const res = await callApi('importEntries', { entries: parsedRows }); await loadEntries(); showToast('success', 'Import Complete', `${res.added} new entries imported (duplicates skipped).`); }
        catch (err) { showToast('error', 'Import Failed', err.message); }
      };
      reader.readAsText(file);
    });

    let rateAccess: Record<string, boolean> | null = null; // null until the rates backend answers
    async function loadUsers() {
      try { const d = await callApi('listUsers'); users = d.users || []; names = d.names || {}; renderUsers(); } catch (_) { return; }
      try { applyLockPolicy((await callApi('getLockPolicy')).policy); } catch (_) {}
      try { const r = await ratesApi('listAccess'); rateAccess = r.ok ? r.access : null; renderUsers(); } catch (_) {}
    }
    function applyLockPolicy(policy) {
      lockPolicy = policy;
      (document.getElementById('lockAll') as HTMLInputElement).checked = policy.all;
      renderUsers();
      setForceLock(policy.all || policy.users.includes(activePerms.email));
    }
    async function saveLockPolicy(change) {
      try { applyLockPolicy((await callApi('saveLockPolicy', change)).policy); showToast('success', 'Saved', 'Auto-Lock setting saved.'); }
      catch (err) { applyLockPolicy(lockPolicy); showToast('error', 'Failed', err.message); }
    }
    document.getElementById('lockAll').addEventListener('change', (e) => saveLockPolicy({ all: (e.target as HTMLInputElement).checked }));
    document.addEventListener('change', (e) => {
      const box = e.target as HTMLInputElement;
      if (box.dataset?.lock) saveLockPolicy({ email: box.dataset.lock, on: box.checked });
    });
    async function toggleRates(idx, allowed) {
      const email = users[idx].email.toLowerCase();
      try {
        const r = await ratesApi('setAccess', { target: email, allowed });
        if (!r.ok) throw new Error(r.error);
        rateAccess[email] = allowed; showToast('success', 'Updated', `Area Rates ${allowed ? 'allowed' : 'removed'} for ${email}.`);
      } catch (err) { renderUsers(); showToast('error', 'Failed', err.message); }
    }
    async function loadAudit() { try { const d = await callApi('getAuditLog'); auditLogs = d.logs || []; names = d.names || {}; if (d.retention) document.getElementById('cfgLogRetention').value = d.retention; renderAudit(); } catch (_) {} }
    async function loadSecuritySettings() {
      try {
        const d = await callApi('getSecuritySettings');
        if (d.config) { document.getElementById('cfgMaxAttempts').value = d.config.maxAttempts; document.getElementById('cfgTimeoutMin').value = d.config.timeoutMinutes; document.getElementById('cfgIdleMin').value = d.config.idleMinutes || 30; }
        const fb = await callApi('getFirebaseSettings');
        if (fb.firebase) {
          document.getElementById('fbProjectId').value = fb.firebase.projectId || '';
          document.getElementById('fbClientEmail').value = fb.firebase.clientEmail || '';
          const badge = document.getElementById('fbKeyStatus');
          if (fb.firebase.hasPrivateKey) { badge.textContent = 'Key Saved'; badge.style.backgroundColor = 'var(--teal-bg)'; badge.style.color = 'var(--teal)'; }
        }
      } catch (_) {}
    }
    function renderAudit() {
      const q = (document.getElementById('auditSearch')?.value || '').trim().toLowerCase(), act = document.getElementById('auditAction')?.value || '';
      const filtered = auditLogs.filter(l => (!q || `${l.email} ${who(l.email)} ${l.details} ${l.time}`.toLowerCase().includes(q)) && (!act || l.action === act));
      document.getElementById('auditBody').innerHTML = filtered.length ? filtered.map(l => `<tr><td class="px-3 py-2 font-mono text-xs whitespace-nowrap" style="color:var(--muted);">${l.time}</td><td class="px-3 py-2 font-medium">${who(l.email)}</td><td class="px-3 py-2"><span class="px-2 py-0.5 rounded text-[11px] font-bold" style="background-color:var(--teal-bg);color:var(--teal);">${l.action}</span></td><td class="px-3 py-2 text-xs" style="color:var(--muted);">${l.details}</td></tr>`).join('') : `<tr><td colspan="4" class="px-4 py-6 text-center text-xs">No logs.</td></tr>`;
    }
    document.getElementById('auditSearch').addEventListener('input', renderAudit);
    document.getElementById('auditAction').addEventListener('change', renderAudit);

    function clearLogs(mode) { openConfirm('Delete Activity Logs', `Delete ${mode === 'all' ? 'ALL activity logs' : `logs older than ${mode} days`}?`, async () => { await callApi('clearAuditLogs', { days: mode }); await loadAudit(); showToast('warning', 'Logs Deleted', 'Activity logs cleaned up.'); }); }
    document.getElementById('logPolicyForm').addEventListener('submit', async (e) => { e.preventDefault(); const btn = document.getElementById('saveLogPolBtn'); setBtnLoading(btn, true, 'Saving...'); try { await callApi('saveLogRetention', { retention: document.getElementById('cfgLogRetention').value }); showToast('success', 'Saved', 'Log retention policy updated.'); } catch (err) { showToast('error', 'Failed', err.message); } finally { setBtnLoading(btn, false); } });
    document.getElementById('securityForm').addEventListener('submit', async (e) => { e.preventDefault(); const btn = document.getElementById('savePolicyBtn'); setBtnLoading(btn, true, 'Saving...'); try { const r = await callApi('saveSecuritySettings', { idleMinutes: document.getElementById('cfgIdleMin').value, maxAttempts: document.getElementById('cfgMaxAttempts').value, timeoutMinutes: document.getElementById('cfgTimeoutMin').value }); idleMinutes = r.config.idleMinutes || 30; resetIdleTimer(); showToast('success', 'Policy Saved', 'Security timeout policy updated.'); } catch (err) { showToast('error', 'Failed', err.message); } finally { setBtnLoading(btn, false); } });
    async function clearLockout(btn) { setBtnLoading(btn, true, 'Clearing...'); try { await callApi('clearLockouts'); showToast('info', 'Cleared', 'All login lockouts cleared.'); } catch (err) { showToast('error', 'Failed', err.message); } finally { setBtnLoading(btn, false); } }
    async function testNotification(btn) {
      const out = document.getElementById('testPushResult');
      out.innerHTML = ''; out.classList.remove('hidden');
      document.getElementById('testTokenBox').classList.add('hidden');
      const log = (ok, text) => { const p = document.createElement('p'); p.textContent = `${ok ? '✓' : '✕'} ${text}`; p.style.color = ok ? 'var(--teal)' : 'var(--error)'; out.appendChild(p); };
      setBtnLoading(btn, true, 'Testing...');
      try {
        if (!messaging) throw new Error('Firebase is not loaded or not configured.');
        if (!('serviceWorker' in navigator) || !('Notification' in window)) throw new Error('This browser does not support push. On iPhone, add the app to the Home Screen first.');
        log(true, 'Firebase loaded and browser supported');
        if (await Notification.requestPermission() !== 'granted') throw new Error('Permission not allowed. Enable notifications in browser site settings.');
        log(true, 'Notification permission allowed');
        await navigator.serviceWorker.register('./firebase-messaging-sw.js');
        const reg = await navigator.serviceWorker.ready;
        log(true, 'Service worker active');
        const token = await messaging.getToken({ vapidKey: FIREBASE_VAPID_KEY, serviceWorkerRegistration: reg });
        if (!token) throw new Error('No push token. Check the VAPID key.');
        log(true, 'Push token created');
        document.getElementById('testToken').value = token;
        document.getElementById('testTokenBox').classList.remove('hidden');
        await callApi('saveFcmToken', { fcmToken: token });
        log(true, 'Token saved to server');
        await reg.showNotification('Test Notification', { body: 'This device can show notifications.' });
        pushNotification('info', 'Test Notification', 'This device can show notifications.');
        log(true, 'Local test sent. This does not test sending from the server.');
      } catch (err) { log(false, err.message); }
      finally { setBtnLoading(btn, false); }
    }

    document.getElementById('firebaseForm').addEventListener('submit', async (e) => {
      e.preventDefault(); const btn = document.getElementById('saveFbBtn'); setBtnLoading(btn, true, 'Saving...');
      try { await callApi('saveFirebaseSettings', { projectId: document.getElementById('fbProjectId').value, clientEmail: document.getElementById('fbClientEmail').value, privateKey: document.getElementById('fbPrivateKey').value }); document.getElementById('fbPrivateKey').value = ''; await loadSecuritySettings(); showToast('success', 'Firebase Saved', 'Push notification settings saved securely.'); }
      catch (err) { showToast('error', 'Failed', err.message); }
      finally { setBtnLoading(btn, false); }
    });

    function who(email) { return safeText(names[String(email || '').toLowerCase()] || email); }
    let nameTarget = '';
    const nameModal = () => document.getElementById('nameModal');
    const nameInput = () => document.getElementById('nameInput') as HTMLInputElement;
    function closeNameModal() { nameModal().classList.add('hidden'); nameTarget = ''; }
    document.addEventListener('click', (ev) => {
      const email = (ev.target as HTMLElement).dataset?.name;
      if (!email) return;
      nameTarget = email;
      document.getElementById('nameEmail').textContent = email;
      nameInput().value = names[email] || '';
      nameModal().classList.remove('hidden');
      nameInput().focus();
    });
    document.getElementById('nameCancelBtn').addEventListener('click', closeNameModal);
    nameModal().addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeNameModal(); });
    document.getElementById('nameForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const email = nameTarget, btn = document.getElementById('nameSaveBtn') as HTMLButtonElement;
      if (!email || btn.disabled) return;
      setBtnLoading(btn, true, 'Saving...');
      try {
        names = (await callApi('saveName', { email, name: nameInput().value })).names || {};
        renderUsers(); renderEntries();
        if (email === activePerms.email) document.getElementById('userEmailBadge').textContent = names[email] || email;
        closeNameModal();
        showToast('success', 'Saved', 'Name updated.');
      } catch (err) { showToast('error', 'Failed', err.message); }
      finally { setBtnLoading(btn, false); }
    });

    function renderUsers() {
      const q = (document.getElementById('userSearch')?.value || '').trim().toLowerCase(), rf = document.getElementById('userRoleFilter')?.value || '';
      const filtered = users.map((u, idx) => ({ ...u, idx })).filter(u => (!q || `${u.email} ${names[u.email] || ''}`.toLowerCase().includes(q)) && (!rf || u.role === rf));
      document.getElementById('usersBody').innerHTML = filtered.length ? filtered.map(u => `
        <tr>
          <td class="px-3 py-2.5 font-medium">${who(u.email)}<div class="text-[11px]" style="color:var(--muted);">${names[u.email] ? u.email : ''} <button type="button" class="ml-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer hover:opacity-80" style="border-color:var(--teal); color:var(--teal); background-color:var(--input-bg);" data-name="${safeText(u.email)}">✎ Edit name</button></div></td>
          <td class="px-3 py-2.5"><span class="px-2 py-0.5 rounded-full text-[11px] font-bold" style="background-color: var(--teal-bg); color: var(--teal);">${u.role}</span></td>
          ${['view','add','edit','del','exp','imp','notify'].map(k => `<td class="px-2 py-2.5 text-center"><input type="checkbox" ${u[k]?'checked':''} ${u.locked?'disabled':''} onchange="togglePerm(${u.idx}, '${k}', this.checked)" class="w-4 h-4 accent-[var(--teal)] cursor-pointer" /></td>`).join('')}
          <td class="px-2 py-2.5 text-center"><input type="checkbox" aria-label="Area Rates access" ${u.locked || (rateAccess && rateAccess[u.email.toLowerCase()] !== false) ? 'checked' : ''} ${u.locked || !rateAccess ? 'disabled' : ''} onchange="toggleRates(${u.idx}, this.checked)" class="w-4 h-4 accent-[var(--teal)] cursor-pointer" /></td>
          <td class="px-2 py-2.5 text-center"><input type="checkbox" aria-label="Force Auto-Lock" data-lock="${safeText(u.email)}" ${lockPolicy.all || lockPolicy.users.includes(u.email) ? 'checked' : ''} ${lockPolicy.all ? 'disabled' : ''} class="w-4 h-4 accent-[var(--teal)] cursor-pointer"></td>
          <td class="px-2 py-2.5 text-center">${u.locked ? '<span class="text-[11px]" style="color:var(--teal);">Active</span>' : `<button onclick="toggleSuspend(${u.idx})" class="px-2 py-0.5 rounded-full text-[11px] font-bold cursor-pointer" style="background-color:${u.suspended?'var(--error-bg)':'var(--teal-bg)'}; color:${u.suspended?'var(--error)':'var(--teal)'};">${u.suspended?'Suspended':'Active'}</button>`}</td>
          <td class="px-3 py-2.5 text-right">${u.locked ? '<span class="text-[11px]" style="color: var(--muted);">Owner</span>' : `<button onclick="removeUser(${u.idx})" class="text-xs font-bold underline cursor-pointer" style="color: var(--error);">Remove</button>`}</td>
        </tr>`).join('') : `<tr><td colspan="13" class="px-4 py-6 text-center text-xs">No matching users.</td></tr>`;
    }
    document.getElementById('userSearch').addEventListener('input', renderUsers);
    document.getElementById('userRoleFilter').addEventListener('change', renderUsers);
    async function togglePerm(idx, key, val) { users[idx][key] = val; try { await callApi('saveUser', { target: users[idx] }); showToast('success', 'Updated', 'Permission saved.'); } catch (err) { showToast('error', 'Failed', err.message); } }
    async function setSuspended(user, suspended) {
      try {
        await callApi('saveUser', { target: { ...user, suspended } });
        user.suspended = suspended; renderUsers(); showToast('warning', 'Updated', `${user.email} ${suspended ? 'Suspended' : 'Active'}.`);
      } catch (err) { showToast('error', 'Failed', err.message); }
    }
    function toggleSuspend(idx) {
      const user = users[idx];
      if (user.suspended) return setSuspended(user, false);
      openConfirm('Suspend User', `Suspend access for ${user.email}?`, () => setSuspended(user, true));
    }
    function removeUser(idx) { const email = users[idx].email; openConfirm('Remove User', `Revoke access for ${email}?`, async () => { await callApi('deleteUser', { email }); await loadUsers(); showToast('warning', 'Removed', `Access revoked for ${email}.`); }); }
    document.getElementById('addUserForm').addEventListener('submit', async (e) => {
      e.preventDefault(); const btn = document.getElementById('addUserBtn'); setBtnLoading(btn, true, 'Saving...');
      const email = document.getElementById('uEmail').value.trim().toLowerCase(), preset = document.getElementById('uPreset').value, name = (document.getElementById('uName') as HTMLInputElement).value.trim();
      const map = { staff:{role:'Staff',view:false,add:true,edit:false,del:false,exp:false,imp:false,notify:true,suspended:false}, editor:{role:'Manager',view:true,add:true,edit:true,del:false,exp:true,imp:false,notify:true,suspended:false}, viewer:{role:'Viewer',view:true,add:false,edit:false,del:false,exp:false,imp:false,notify:true,suspended:false}, admin:{role:'Admin',view:true,add:true,edit:true,del:true,exp:true,imp:true,notify:true,suspended:false} };
      try { await callApi('saveUser', { target: { email, ...map[preset] } }); if (name) await callApi('saveName', { email, name }); e.target.reset(); await loadUsers(); showToast('success', 'Saved', `${email} added.`); }
      catch (err) { showToast('error', 'Failed', err.message); }
      finally { setBtnLoading(btn, false); }
    });

function openSatelliteMap() {
  if (!navigator.geolocation) return showToast('error', 'Location', 'This browser does not support location.');
  const win = window.open('', '_blank');
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      const url = `https://www.google.com/maps/@?api=1&map_action=map&center=${coords.latitude},${coords.longitude}&zoom=18&basemap=satellite`;
      if (win) { win.opener = null; win.location.href = url; } else window.location.href = url;
    },
    () => { win?.close(); showToast('error', 'Location', 'Unable to get location. Please allow permission.'); },
    { enableHighAccuracy: true, timeout: 15000 }
  );
}

// Used by onclick="..." handlers in HTML
Object.assign(window, { testMyNotification, openSatelliteMap, clearLockout, clearLogs, closeEdit, closeNotifInbox, closeNotifModal, closeReceipt, closeSummaryModal, closeViewEntry, copySummary, deleteOne, deleteRange, downloadDemoImport, exportExcel, exportRange, jumpToOverdue, loadEntries, markAllNotifsRead, markNotifRead, openEdit, openNotifInbox, openNotifModal, openReceipt, printReceipt, openSummaryModal, openViewEntry, quickStatus, removeUser, switchTab, testNotification, togglePerm, toggleRates, toggleSidebar, toggleSuspend });

// Signs this device out soon after the account is taken over on another one
async function checkSession() {
  if (!sessionToken || document.getElementById('appView').classList.contains('hidden')) return;
  try { setForceLock((await callApi('ping')).forceLock); } catch (_) {} // callApi handles SESSION_REPLACED
}
setInterval(checkSession, 30000);
document.addEventListener('visibilitychange', checkSession);

resumeSession();

export {};