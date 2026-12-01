// ============================================================
//  LOGGER
//  Logs estructurados (aparecen en `firebase functions:log` y en la consola de
//  Firebase → Functions → Registros). Cada línea: [evento] { datos }.
//  Nunca se imprimen tokens, códigos de autorización ni secretos.
// ============================================================

const { logger } = require('firebase-functions');

const SENSITIVE_KEYS = [
    'access_token', 'refresh_token', 'id_token', 'code', 'client_secret',
    'authorization', 'password', 'adminPassword', 'token'
];

function redact(value, depth = 0) {
    if (value === null || value === undefined || depth > 5) return value;
    if (Array.isArray(value)) return value.map(v => redact(v, depth + 1));
    if (typeof value === 'object') {
        const out = {};
        for (const [key, val] of Object.entries(value)) {
            out[key] = SENSITIVE_KEYS.includes(key) ? '[REDACTED]' : redact(val, depth + 1);
        }
        return out;
    }
    return value;
}

/**
 * Convierte un error (incluidos los de googleapis/gaxios) en un objeto legible.
 */
function serializeError(err) {
    if (!err) return null;
    const data = err.response && err.response.data;
    return redact({
        name: err.name,
        message: err.message,
        errorCode: err.code,
        httpStatus: err.response && err.response.status,
        googleError: data && (data.error_description || data.error),
        googleDetails: (data && data.error && data.error.errors) || err.errors,
        stack: err.stack ? err.stack.split('\n').slice(0, 6).join('\n') : undefined
    });
}

/** Enmascara un valor largo: "123456789-abc...gle.com" */
function mask(value, head = 12, tail = 6) {
    if (!value) return null;
    const str = String(value);
    return str.length <= head + tail ? str : `${str.slice(0, head)}...${str.slice(-tail)}`;
}

const SEVERITY = { debug: 'DEBUG', info: 'INFO', warn: 'WARNING', error: 'ERROR' };

// logger.write evita que firebase-functions agregue su propio stack al mensaje de los ERROR
function make(level) {
    return (event, data) => logger.write({
        severity: SEVERITY[level],
        message: `[${event}]`,
        ...redact(data || {})
    });
}

module.exports = {
    debug: make('debug'),
    info: make('info'),
    warn: make('warn'),
    error: make('error'),
    serializeError,
    redact,
    mask
};
