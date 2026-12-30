// ============================================================================
// Reckoner Technical Services Private Limited — Firebase Background Push Worker
// Upload this file to the ROOT of your GitHub Pages repo alongside index.html.
// Replace FIREBASE_CONFIG values with your Firebase Web App config.
// ============================================================================
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyAyllLkFC0xdlCgdlX0Wfi0K-qVBTM_zbk',
  authDomain: 'reckoner-tracker.firebaseapp.com',
  projectId: 'reckoner-tracker',
  storageBucket: 'reckoner-tracker.firebasestorage.app',
  messagingSenderId: '718583768791',
  appId: '1:718583768791:web:f6870ff403a32398dbb292'
});

const messaging = firebase.messaging();

// Firebase shows background notifications itself; showing them here again made duplicates.

// Keep background alerts so the app can list them under the bell
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.some(w => w.visibilityState === 'visible')) return; // the open app adds it itself
    let n;
    try { n = event.data.json().notification; } catch (_) { return; }
    if (!n) return;
    const box = await caches.open('reckoner-inbox');
    await box.put('./inbox/' + Date.now(), new Response(JSON.stringify({ title: n.title, body: n.body, at: Date.now() })));
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow('./'));
});