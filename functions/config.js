const { defineString, defineSecret } = require('firebase-functions/params');

// Parámetros de la función. Si GOOGLE_CLIENT_ID no está definido (ni en functions/.env),
// `firebase deploy` lo pregunta por consola y lo guarda en functions/.env.<proyecto>.
module.exports = {
    GOOGLE_CLIENT_ID: defineString('GOOGLE_CLIENT_ID', {
        description: 'ID de cliente OAuth 2.0 de Google (termina en .apps.googleusercontent.com)'
    }),
    // En un entorno real, definí estos valores en functions/.env con tu propio dominio.
    REDIRECT_URI: defineString('REDIRECT_URI', {
        default: 'http://localhost:5000/api/auth/google/callback'
    }),
    FRONTEND_URL: defineString('FRONTEND_URL', {
        default: 'http://localhost:5000'
    }),
    // Secreto: se carga con `firebase functions:secrets:set GOOGLE_CLIENT_SECRET`
    GOOGLE_CLIENT_SECRET: defineSecret('GOOGLE_CLIENT_SECRET')
};
