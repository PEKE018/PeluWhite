// ============================================================
//  DIAGNÓSTICO
//  GET /api/debug              → estado del backend, configuración y token (sin secretos)
//  GET /api/debug?calendar=1   → además prueba de verdad la conexión con Google Calendar
//
//  No devuelve tokens ni secretos. Una vez que todo ande bien, podés quitar esta
//  ruta (la línea app.use('/api/debug', ...) en index.js).
// ============================================================

const express = require('express');
const router = express.Router();
const { google } = require('googleapis');
const admin = require('firebase-admin');
const config = require('../config');
const log = require('../utils/logger');
const { getTokens } = require('../utils/db');
const { getAuthorizedClient } = require('../utils/googleAuth');

const TOKEN_KEY = process.env.PRIMARY_STYLIST_KEY || 'demo-primary';

router.get('/', async (req, res) => {
    const report = {
        ok: true,
        time: new Date().toISOString(),
        node: process.version,
        service: process.env.K_SERVICE || null,
        revision: process.env.K_REVISION || null,
        config: {},
        firestore: {},
        tokens: {},
        problems: []
    };

    // ---- Configuración
    try {
        const clientId = (config.GOOGLE_CLIENT_ID.value() || '').trim();
        const secret = config.GOOGLE_CLIENT_SECRET.value() || '';
        report.config = {
            clientId: log.mask(clientId),
            clientIdLooksValid: clientId.endsWith('.apps.googleusercontent.com') && !clientId.startsWith('your-client-id'),
            redirectUri: config.REDIRECT_URI.value(),
            frontendUrl: config.FRONTEND_URL.value(),
            secretLoaded: secret.length > 0,
            secretLength: secret.length, // un secreto de Google suele tener 35 caracteres y empezar con GOCSPX-
            secretLooksValid: secret.startsWith('GOCSPX-') && secret.length >= 30,
            tokenKey: TOKEN_KEY
        };
        if (!report.config.clientIdLooksValid) report.problems.push('GOOGLE_CLIENT_ID no es válido');
        if (!report.config.secretLoaded) report.problems.push('GOOGLE_CLIENT_SECRET no está cargado');
        else if (!report.config.secretLooksValid) report.problems.push('GOOGLE_CLIENT_SECRET tiene un formato raro (¿espacios, comillas o salto de línea?)');
    } catch (error) {
        report.config = { error: error.message };
        report.problems.push('No se pudo leer la configuración: ' + error.message);
    }

    // ---- Firestore
    try {
        const t0 = Date.now();
        await admin.firestore().collection('settings').doc('config').get();
        report.firestore = { reachable: true, ms: Date.now() - t0 };
    } catch (error) {
        report.firestore = { reachable: false, error: error.message };
        report.problems.push('Firestore no responde: ' + error.message);
    }

    // ---- Tokens guardados
    try {
        const tokens = await getTokens(TOKEN_KEY);
        report.tokens = {
            docExists: !!tokens,
            hasRefreshToken: !!(tokens && tokens.refresh_token),
            hasAccessToken: !!(tokens && tokens.access_token),
            scope: tokens && tokens.scope,
            expiresAt: tokens && tokens.expiry_date ? new Date(tokens.expiry_date).toISOString() : null,
            accessTokenExpired: tokens && tokens.expiry_date ? tokens.expiry_date < Date.now() : null,
            updatedAt: tokens && tokens.updatedAt
        };
        if (!tokens) report.problems.push('No hay tokens guardados: el calendario no está conectado');
        else if (!tokens.refresh_token) report.problems.push('Hay tokens pero sin refresh_token: hay que reconectar');
        else if (tokens.scope && !tokens.scope.includes('calendar.events')) report.problems.push('El token no incluye el permiso calendar.events: hay que reconectar');
    } catch (error) {
        report.tokens = { error: error.message };
        report.problems.push('No se pudieron leer los tokens: ' + error.message);
    }

    // ---- Prueba real contra Google Calendar (opcional)
    if (req.query.calendar === '1') {
        const t0 = Date.now();
        try {
            const { auth, refreshed } = await getAuthorizedClient(TOKEN_KEY);
            const calendar = google.calendar({ version: 'v3', auth });
            const list = await calendar.events.list({ calendarId: 'primary', maxResults: 1, singleEvents: true });
            report.calendarTest = {
                ok: true,
                ms: Date.now() - t0,
                tokenRefreshed: refreshed,
                eventsReadable: Array.isArray(list.data.items),
                timeZone: list.data.timeZone
            };
        } catch (error) {
            const detail = log.serializeError(error);
            report.calendarTest = {
                ok: false,
                ms: Date.now() - t0,
                reason: error.code === 'NO_TOKENS' ? 'not_authorized' : (error.refreshFailed ? 'refresh_failed' : 'calendar_error'),
                message: error.message,
                googleError: detail.googleError,
                httpStatus: detail.httpStatus
            };
            report.problems.push('Falló la prueba contra Google Calendar: ' + (detail.googleError || error.message));
        }
    }

    report.ok = report.problems.length === 0;
    log.info('debug.report', { ok: report.ok, problems: report.problems, calendarTest: report.calendarTest });
    res.json(report);
});

module.exports = router;
