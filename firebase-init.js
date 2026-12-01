// ============================================================
//  ARRANQUE DE FIREBASE (OPCIONAL)
// ============================================================
// En modo demo NO se inicializa Firebase: window.db queda en null y la
// aplicación usa únicamente localStorage aislado. Esto evita cualquier
// lectura/escritura sobre el proyecto del negocio real y sobre Google Calendar.
//
// Para probar la integración real, creá `firebase-config.js` (ignorado por git)
// a partir de `firebase-config.example.js` y poné demoMode: false en config.js.
// ============================================================

(function () {
    'use strict';

    const CFG = window.ATELIER_CONFIG || {};
    window.db = null;

    if (CFG.demoMode) {
        window.firebaseReady = Promise.resolve(null);
        console.info('[Demo] Modo demostración activo: Firebase y Google Calendar desactivados. Los datos son locales y ficticios.');
        return;
    }

    window.firebaseReady = (async function () {
        try {
            if (!window.FIREBASE_CONFIG) {
                await import('./firebase-config.js');
            }
            if (!window.FIREBASE_CONFIG) {
                console.warn('[Firebase] Falta firebase-config.js. La app funcionará solo con localStorage.');
                return null;
            }
            const { initializeApp } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js');
            const { getFirestore } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
            const app = initializeApp(window.FIREBASE_CONFIG);
            window.db = getFirestore(app);
            console.info('[Firebase] Firestore inicializado en modo conectado.');
            return window.db;
        } catch (error) {
            console.error('[Firebase] No se pudo inicializar:', error.message);
            return null;
        }
    })();
})();
