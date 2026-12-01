const express = require('express');
const router = express.Router();
const { 
    getAuthUrl, 
    getTokensFromCode
} = require('../utils/googleAuth');
const { saveTokens, getTokens, removeTokens } = require('../utils/db');
const config = require('../config');
const log = require('../utils/logger');

// Clave fija para el único profesional. Los tokens siempre se guardan bajo
// esta clave, independientemente del ID numérico del frontend, para evitar
// pérdidas cuando el profesional se borra y recrea.
const TOKEN_KEY = process.env.PRIMARY_STYLIST_KEY || 'demo-primary';

/**
 * GET /api/auth/google/callback
 * Handle OAuth callback from Google
 */
router.get('/google/callback', async (req, res) => {
    const { code, state, error: googleError, error_description: googleErrorDescription } = req.query;
    const stylistId = state; // Retrieve stylistId from state parameter
    const frontendUrl = config.FRONTEND_URL.value();
    
    log.info('oauth.callback.received', {
        reqId: req.requestId,
        hasCode: !!code,
        state,
        googleError: googleError || null,
        googleErrorDescription: googleErrorDescription || null
    });
    
    // El usuario canceló o Google devolvió un error (access_denied, etc.)
    if (googleError) {
        log.warn('oauth.callback.googleError', { reqId: req.requestId, googleError, googleErrorDescription });
        return res.redirect(`${frontendUrl}/?calendar_auth=error&message=${encodeURIComponent(googleErrorDescription || googleError)}`);
    }
    
    if (!code) {
        log.warn('oauth.callback.noCode', { reqId: req.requestId });
        return res.status(400).send('Authorization code not received');
    }
    
    if (!stylistId) {
        log.warn('oauth.callback.noState', { reqId: req.requestId });
        return res.status(400).send('Stylist ID not found');
    }
    
    try {
        // Exchange code for tokens
        const tokens = await getTokensFromCode(code);
        
        if (!tokens.refresh_token) {
            // Sin refresh_token la conexión dura solo ~1 hora
            log.error('oauth.callback.noRefreshToken', {
                reqId: req.requestId,
                hint: 'Google no entregó refresh_token. Revocá el acceso de la app en myaccount.google.com/permissions y reconectá.'
            });
            return res.redirect(`${frontendUrl}/?calendar_auth=error&message=${encodeURIComponent('Google no entregó el permiso permanente. Quitá el acceso de la app en myaccount.google.com/permissions y volvé a conectar.')}`);
        }
        
        // Save tokens under fixed key (independent of frontend numeric ID)
        const saved = await saveTokens(TOKEN_KEY, tokens);
        
        if (!saved) {
            log.error('oauth.callback.saveFailed', { reqId: req.requestId, key: TOKEN_KEY });
            return res.redirect(`${frontendUrl}/?calendar_auth=error&message=${encodeURIComponent('No se pudo guardar la conexión en la base de datos. Revisá los logs del backend.')}`);
        }
        
        log.info('oauth.callback.success', { reqId: req.requestId, key: TOKEN_KEY, scope: tokens.scope });
        
        res.redirect(`${frontendUrl}/?calendar_auth=success&stylist=${encodeURIComponent(stylistId)}`);
        
    } catch (error) {
        log.error('oauth.callback.failed', { reqId: req.requestId, error: log.serializeError(error) });
        res.redirect(`${frontendUrl}/?calendar_auth=error&message=${encodeURIComponent(error.message)}`);
    }
});

/**
 * GET /api/auth/google/:stylistId
 * Generate authorization URL for a stylist to connect their Google Calendar
 */
router.get('/google/:stylistId', (req, res) => {
    const { stylistId } = req.params;
    
    if (!stylistId) {
        return res.status(400).json({ error: 'stylistId is required' });
    }
    
    try {
        // Store stylistId in state parameter to retrieve it in callback
        const authUrl = getAuthUrl() + `&state=${encodeURIComponent(stylistId)}`;
        
        log.info('oauth.start', { reqId: req.requestId, stylistId });
        
        res.json({ 
            authUrl,
            message: 'Redirect user to this URL to authorize Google Calendar access'
        });
    } catch (error) {
        log.error('oauth.start.failed', { reqId: req.requestId, error: log.serializeError(error) });
        res.status(500).json({ error: 'No se pudo iniciar la autorización', message: error.message });
    }
});

/**
 * GET /api/auth/status/:stylistId
 * Check if a stylist has authorized their calendar
 */
router.get('/status/:stylistId', async (req, res) => {
    const { stylistId } = req.params;
    
    if (!stylistId) {
        return res.status(400).json({ error: 'stylistId is required' });
    }
    
    try {
        const tokens = await getTokens(TOKEN_KEY);
        const isAuthorized = !!(tokens && tokens.refresh_token);
        
        log.info('oauth.status', {
            reqId: req.requestId,
            stylistId,
            key: TOKEN_KEY,
            authorized: isAuthorized,
            docExists: !!tokens,
            hasRefreshToken: !!(tokens && tokens.refresh_token),
            updatedAt: tokens && tokens.updatedAt
        });
        
        res.json({ 
            stylistId,
            authorized: isAuthorized,
            message: isAuthorized 
                ? 'Calendar is connected' 
                : 'Calendar not connected yet'
        });
    } catch (error) {
        log.error('oauth.status.failed', { reqId: req.requestId, error: log.serializeError(error) });
        res.status(500).json({ 
            error: 'Failed to check authorization status',
            message: error.message 
        });
    }
});

/**
 * DELETE /api/auth/disconnect/:stylistId
 * Disconnect stylist's Google Calendar
 */
router.delete('/disconnect/:stylistId', async (req, res) => {
    const { stylistId } = req.params;
    
    if (!stylistId) {
        return res.status(400).json({ error: 'stylistId is required' });
    }
    
    try {
        const success = await removeTokens(TOKEN_KEY);
        log.info('oauth.disconnect', { reqId: req.requestId, stylistId, key: TOKEN_KEY, success });
        
        if (!success) {
            return res.status(500).json({ error: 'Failed to disconnect calendar' });
        }
        
        res.json({ 
            success: true,
            message: 'Calendar disconnected successfully',
            stylistId
        });
    } catch (error) {
        log.error('oauth.disconnect.failed', { reqId: req.requestId, error: log.serializeError(error) });
        res.status(500).json({ 
            error: 'Failed to disconnect calendar',
            message: error.message 
        });
    }
});

module.exports = router;
