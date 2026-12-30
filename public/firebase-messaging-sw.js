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