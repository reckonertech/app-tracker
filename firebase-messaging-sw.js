// ============================================================================
// Reckoner Technical Services Private Limited — Firebase Background Push Worker
// Upload this file to the ROOT of your GitHub Pages repo alongside index.html.
// Replace FIREBASE_CONFIG values with your Firebase Web App config.
// ============================================================================
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyA0c-uC-qOoQyyCc47qRgUIyLKlXP0Ma94',
  authDomain: 'recknor-tracker-3411d.firebaseapp.com',
  projectId: 'recknor-tracker-3411d',
  storageBucket: 'recknor-tracker-3411d.firebasestorage.app',
  messagingSenderId: '624930669303',
  appId: '1:624930669303:web:5e188274bcf03acb6489f2'
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = (payload.notification && payload.notification.title) || 'Reckoner Application Tracker';
  const body  = (payload.notification && payload.notification.body)  || 'You have a new update.';
  self.registration.showNotification(title, {
    body,
    badge: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="%23B6891B"/></svg>',
    data: payload.data || {}
  });
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow('./'));
});