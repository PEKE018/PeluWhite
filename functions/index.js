const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const log = require('./utils/logger');

// Credenciales automáticas del proyecto: no hace falta service account ni JSON.
admin.initializeApp();

const config = require('./config');

const authRoutes = require('./routes/auth');
const appointmentRoutes = require('./routes/appointments');
const calendarRoutes = require('./routes/calendar');
const debugRoutes = require('./routes/debug');

const app = express();

// Con la rewrite de Firebase Hosting (/api/**) todo es mismo origen, así que CORS
// solo hace falta para pruebas locales o para llamadas directas a la función.
// Configurá ALLOWED_ORIGINS (separados por coma) con los dominios de tu entorno.
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ||
    'http://localhost:5000,http://127.0.0.1:5000,http://localhost:8080')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);
app.use(cors({
    origin: (origin, cb) => cb(null, !origin || ALLOWED_ORIGINS.includes(origin)),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

// ---------- LOGS DE CADA REQUEST ----------
let configLogged = false;
app.use((req, res, next) => {
    const start = Date.now();
    const fullPath = req.originalUrl.split('?')[0]; // req.path cambia al pasar por los routers
    req.requestId = crypto.randomBytes(4).toString('hex');
    res.setHeader('X-Request-Id', req.requestId);

    // Una vez por arranque en frío: configuración (sin secretos)
    if (!configLogged) {
        configLogged = true;
        try {
            const secret = config.GOOGLE_CLIENT_SECRET.value() || '';
            log.info('startup.config', {
                node: process.version,
                revision: process.env.K_REVISION,
                clientId: log.mask(config.GOOGLE_CLIENT_ID.value()),
                redirectUri: config.REDIRECT_URI.value(),
                frontendUrl: config.FRONTEND_URL.value(),
                secretLoaded: secret.length > 0,
                secretLength: secret.length
            });
        } catch (error) {
            log.error('startup.configError', { error: log.serializeError(error) });
        }
    }

    log.info('http.request', {
        id: req.requestId,
        method: req.method,
        path: fullPath,
        queryKeys: Object.keys(req.query),
        origin: req.get('origin') || null,
        userAgent: (req.get('user-agent') || '').slice(0, 90)
    });

    res.on('finish', () => {
        const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
        log[level]('http.response', {
            id: req.requestId,
            method: req.method,
            path: fullPath,
            status: res.statusCode,
            ms: Date.now() - start
        });
    });
    next();
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rutas (todas bajo /api para coincidir con la rewrite de Hosting)
app.use('/api/auth', authRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/debug', debugRoutes); // diagnóstico: se puede quitar cuando todo funcione

app.get(['/api', '/api/health'], (req, res) => {
    res.json({
        status: 'ok',
        message: 'Backend de turnos funcionando en Firebase',
        timestamp: new Date().toISOString()
    });
});

// Error handler
app.use((err, req, res, next) => {
    log.error('http.unhandledError', { id: req.requestId, path: req.path, error: log.serializeError(err) });
    res.status(500).json({
        error: 'Internal server error',
        message: err.message
    });
});

exports.api = onRequest(
    {
        region: 'southamerica-east1',
        secrets: [config.GOOGLE_CLIENT_SECRET],
        timeoutSeconds: 60,
        memory: '256MiB',
        maxInstances: 5
    },
    app
);
