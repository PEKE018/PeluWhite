const { google } = require('googleapis');
const config = require('../config');
const log = require('./logger');
const { getTokens, saveTokens } = require('./db');

// OAuth2 Client Configuration
// Se crea un cliente nuevo por uso: GOOGLE_CLIENT_SECRET llega como secreto en tiempo
// de ejecución y así evitamos compartir credenciales entre requests simultáneos.
function newOAuthClient() {
    const clientId = (config.GOOGLE_CLIENT_ID.value() || '').trim();
    if (!clientId || !clientId.endsWith('.apps.googleusercontent.com') || clientId.startsWith('your-client-id')) {
        throw new Error('GOOGLE_CLIENT_ID no está configurado correctamente. Cargá el ID de cliente OAuth real y volvé a desplegar.');
    }
    return new google.auth.OAuth2(
        clientId,
        config.GOOGLE_CLIENT_SECRET.value(),
        config.REDIRECT_URI.value()
    );
}

// Scopes needed for Google Calendar
const SCOPES = [
    // Solo eventos: alcanza para crear, modificar y eliminar turnos (permiso mínimo necesario)
    'https://www.googleapis.com/auth/calendar.events'
];

/**
 * Generate authentication URL for OAuth flow
 */
function getAuthUrl() {
    const url = newOAuthClient().generateAuthUrl({
        access_type: 'offline',
        scope: SCOPES,
        prompt: 'consent' // Force to get refresh token
    });
    log.info('oauth.authUrl.generated', {
        clientId: log.mask(config.GOOGLE_CLIENT_ID.value()),
        redirectUri: config.REDIRECT_URI.value(),
        scopes: SCOPES
    });
    return url;
}

/**
 * Exchange authorization code for tokens
 */
async function getTokensFromCode(code) {
    log.info('oauth.codeExchange.start', { codeLength: code ? String(code).length : 0 });
    const t0 = Date.now();
    try {
        const { tokens } = await newOAuthClient().getToken(code);
        log.info('oauth.codeExchange.ok', {
            ms: Date.now() - t0,
            hasAccessToken: !!tokens.access_token,
            hasRefreshToken: !!tokens.refresh_token,
            scope: tokens.scope,
            expiresAt: tokens.expiry_date ? new Date(tokens.expiry_date).toISOString() : null
        });
        return tokens;
    } catch (error) {
        log.error('oauth.codeExchange.failed', { ms: Date.now() - t0, error: log.serializeError(error) });
        throw error;
    }
}

/**
 * Set credentials for OAuth client
 */
function setCredentials(tokens) {
    const client = newOAuthClient();
    client.setCredentials(tokens);
    return client;
}

/**
 * Refresh access token if expired
 */
async function refreshAccessToken(refreshToken) {
    const client = newOAuthClient();
    client.setCredentials({
        refresh_token: refreshToken
    });
    
    const { credentials } = await client.refreshAccessToken();
    // Google no siempre devuelve el refresh_token al renovar: lo conservamos
    return { refresh_token: refreshToken, ...credentials };
}

/**
 * Devuelve un cliente OAuth listo para usar con los tokens guardados, renovando el
 * access token si venció (o está por vencer). Lanza error con code 'NO_TOKENS' si el
 * calendario nunca se conectó, y refreshFailed=true si Google rechazó el refresh_token.
 */
async function getAuthorizedClient(tokenKey) {
    const stored = await getTokens(tokenKey);

    if (!stored || !stored.refresh_token) {
        log.warn('oauth.tokens.missing', { tokenKey, exists: !!stored, hasRefreshToken: !!(stored && stored.refresh_token) });
        const err = new Error('Calendar not authorized');
        err.code = 'NO_TOKENS';
        throw err;
    }

    let tokens = stored;
    let refreshed = false;
    const msLeft = stored.expiry_date ? stored.expiry_date - Date.now() : null;

    if (!stored.access_token || (msLeft !== null && msLeft < 60 * 1000)) {
        log.info('oauth.refresh.start', {
            tokenKey,
            reason: !stored.access_token ? 'sin access_token' : 'access_token vencido o por vencer',
            minutesLeft: msLeft === null ? null : Math.round(msLeft / 60000)
        });
        const t0 = Date.now();
        try {
            const fresh = await refreshAccessToken(stored.refresh_token);
            tokens = { ...stored, ...fresh };
            const saved = await saveTokens(tokenKey, tokens);
            refreshed = true;
            log.info('oauth.refresh.ok', {
                ms: Date.now() - t0,
                saved,
                newExpiry: tokens.expiry_date ? new Date(tokens.expiry_date).toISOString() : null
            });
        } catch (error) {
            log.error('oauth.refresh.failed', {
                ms: Date.now() - t0,
                hint: 'Si dice invalid_grant: el permiso fue revocado o venció. Hay que reconectar el calendario.',
                error: log.serializeError(error)
            });
            error.refreshFailed = true;
            throw error;
        }
    } else {
        log.debug('oauth.tokens.valid', { tokenKey, minutesLeft: msLeft === null ? null : Math.round(msLeft / 60000) });
    }

    return { auth: setCredentials(tokens), tokens, refreshed };
}

/**
 * Create calendar event
 */
async function createCalendarEvent(auth, eventDetails) {
    try {
        const calendar = google.calendar({ version: 'v3', auth });
        
        // Support both old format (startDateTime/endDateTime) and new format (start/end objects)
        const start = eventDetails.start || {
            dateTime: eventDetails.startDateTime,
            timeZone: 'America/Argentina/Buenos_Aires'
        };
        
        const end = eventDetails.end || {
            dateTime: eventDetails.endDateTime,
            timeZone: 'America/Argentina/Buenos_Aires'
        };
        
        const event = {
            summary: eventDetails.summary,
            description: eventDetails.description,
            start,
            end,
            attendees: eventDetails.attendees || [],
            reminders: {
                useDefault: false,
                overrides: [
                    { method: 'email', minutes: 24 * 60 },
                    { method: 'popup', minutes: 60 }
                ]
            },
            colorId: '5' // Yellow/Mustard color
        };
        
        log.info('calendar.insert.start', {
            summary: event.summary,
            start: event.start,
            end: event.end,
            attendees: (event.attendees || []).length
        });
        
        const response = await calendar.events.insert({
            calendarId: 'primary',
            resource: event,
            sendUpdates: 'all' // Send email notifications
        });
        
        log.info('calendar.insert.ok', { eventId: response.data.id, htmlLink: response.data.htmlLink });
        return response.data;
        
    } catch (error) {
        log.error('calendar.insert.failed', { error: log.serializeError(error) });
        throw error;
    }
}

/**
 * Delete calendar event
 */
async function deleteCalendarEvent(auth, eventId) {
    const calendar = google.calendar({ version: 'v3', auth });
    
    log.info('calendar.delete.start', { eventId });
    try {
        await calendar.events.delete({
            calendarId: 'primary',
            eventId: eventId,
            sendUpdates: 'all'
        });
        log.info('calendar.delete.ok', { eventId });
    } catch (error) {
        log.error('calendar.delete.failed', { eventId, error: log.serializeError(error) });
        throw error;
    }
}

/**
 * Update calendar event
 */
async function updateCalendarEvent(auth, eventId, eventDetails) {
    const calendar = google.calendar({ version: 'v3', auth });
    
    const event = {
        summary: eventDetails.summary,
        description: eventDetails.description,
        start: {
            dateTime: eventDetails.startDateTime,
            timeZone: 'America/Argentina/Buenos_Aires'
        },
        end: {
            dateTime: eventDetails.endDateTime,
            timeZone: 'America/Argentina/Buenos_Aires'
        },
        attendees: eventDetails.attendees || []
    };
    
    const response = await calendar.events.update({
        calendarId: 'primary',
        eventId: eventId,
        resource: event,
        sendUpdates: 'all'
    });
    
    return response.data;
}

module.exports = {
    getAuthUrl,
    getTokensFromCode,
    setCredentials,
    refreshAccessToken,
    getAuthorizedClient,
    createCalendarEvent,
    deleteCalendarEvent,
    updateCalendarEvent
};
