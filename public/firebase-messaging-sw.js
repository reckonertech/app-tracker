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

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow('./'));
});