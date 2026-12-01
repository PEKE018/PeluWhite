// Copiá este archivo como `firebase-config.js` (ignorado por git) y completá
// los valores de TU proyecto de Firebase. Nunca subas credenciales al repo.
//
// Requisitos para activar la integración real:
//   1. En config.js poner demoMode: false.
//   2. Crear el proyecto de Firebase y habilitar Firestore + Hosting.
//   3. Desplegar las Cloud Functions de `functions/` con sus propias variables
//      de entorno y secretos (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, etc.).
//   4. Configurar su propia cuenta OAuth de Google Calendar para el entorno de
//      prueba. No reutilizar el proyecto del negocio original.
window.FIREBASE_CONFIG = {
    apiKey: 'TU_API_KEY',
    authDomain: 'TU_PROYECTO.firebaseapp.com',
    projectId: 'TU_PROYECTO',
    storageBucket: 'TU_PROYECTO.firebasestorage.app',
    messagingSenderId: 'TU_SENDER_ID',
    appId: 'TU_APP_ID'
};
