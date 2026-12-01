// ============================================================
//  FIRESTORE DATA LAYER
//  Capa de datos sobre Firestore (Admin SDK)
// ============================================================

const admin = require('firebase-admin');
const log = require('./logger');

// Firestore se obtiene recién cuando se usa (admin.initializeApp() se llama en index.js)
const getDb = () => admin.firestore();

function toFirestoreId(value) {
    return String(value);
}

// ============================================================
//  TOKENS MANAGEMENT (OAuth tokens for stylists)
// ============================================================

/**
 * Save stylist's Google Calendar tokens
 */
async function saveTokens(stylistId, tokens) {
    try {
        await getDb().collection('tokens').doc(toFirestoreId(stylistId)).set({
            ...tokens,
            updatedAt: new Date().toISOString()
        });
        log.info('db.tokens.saved', { key: stylistId, hasRefreshToken: !!tokens.refresh_token, scope: tokens.scope });
        return true;
    } catch (error) {
        log.error('db.tokens.saveFailed', { key: stylistId, error: log.serializeError(error) });
        return false;
    }
}

/**
 * Get stylist's tokens
 */
async function getTokens(stylistId) {
    try {
        const doc = await getDb().collection('tokens').doc(toFirestoreId(stylistId)).get();
        return doc.exists ? doc.data() : null;
    } catch (error) {
        log.error('db.tokens.getFailed', { key: stylistId, error: log.serializeError(error) });
        return null;
    }
}

/**
 * Check if stylist has authorized calendar
 */
async function hasAuthorizedCalendar(stylistId) {
    try {
        const tokens = await getTokens(stylistId);
        return tokens && tokens.refresh_token ? true : false;
    } catch (error) {
        log.error('db.tokens.checkFailed', { key: stylistId, error: log.serializeError(error) });
        return false;
    }
}

/**
 * Remove stylist's tokens
 */
async function removeTokens(stylistId) {
    try {
        await getDb().collection('tokens').doc(toFirestoreId(stylistId)).delete();
        log.info('db.tokens.removed', { key: stylistId });
        return true;
    } catch (error) {
        log.error('db.tokens.removeFailed', { key: stylistId, error: log.serializeError(error) });
        return false;
    }
}

// ============================================================
//  APPOINTMENTS MANAGEMENT (Sync with calendar events)
// ============================================================

/**
 * Save appointment with calendar event ID
 */
async function saveAppointment(appointment) {
    try {
        const docRef = getDb().collection('appointments').doc(toFirestoreId(appointment.id));
        await docRef.set({
            ...appointment,
            updatedAt: new Date().toISOString()
        }, { merge: true });
        log.info('db.appointment.saved', { id: appointment.id, status: appointment.status, hasCalendarEvent: !!appointment.calendarEventId });
        return appointment;
    } catch (error) {
        log.error('db.appointment.saveFailed', { id: appointment && appointment.id, error: log.serializeError(error) });
        throw error;
    }
}

/**
 * Get all appointments
 */
async function getAppointments() {
    try {
        const snapshot = await getDb().collection('appointments').get();
        return snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));
    } catch (error) {
        log.error('db.appointments.listFailed', { error: log.serializeError(error) });
        return [];
    }
}

/**
 * Get appointment by ID
 */
async function getAppointmentById(id) {
    try {
        const doc = await getDb().collection('appointments').doc(toFirestoreId(id)).get();
        return doc.exists ? { id: doc.id, ...doc.data() } : null;
    } catch (error) {
        log.error('db.appointment.getFailed', { id, error: log.serializeError(error) });
        return null;
    }
}

/**
 * Get appointments by stylist
 */
async function getAppointmentsByStylist(stylistId) {
    try {
        const snapshot = await getDb().collection('appointments')
            .where('stylistId', '==', stylistId)
            .get();
        return snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));
    } catch (error) {
        log.error('db.appointments.byStylistFailed', { stylistId, error: log.serializeError(error) });
        return [];
    }
}

/**
 * Get business settings
 */
async function getSettings() {
    try {
        const doc = await getDb().collection('settings').doc('config').get();
        return doc.exists ? doc.data() : {};
    } catch (error) {
        log.error('db.settings.getFailed', { error: log.serializeError(error) });
        return {};
    }
}

/**
 * Delete appointment
 */
async function deleteAppointment(id) {
    try {
        await getDb().collection('appointments').doc(toFirestoreId(id)).delete();
        log.info('db.appointment.deleted', { id });
        return true;
    } catch (error) {
        log.error('db.appointment.deleteFailed', { id, error: log.serializeError(error) });
        return false;
    }
}

/**
 * Update only the status of an appointment (confirmed / completed / pending)
 */
async function updateAppointmentStatus(id, status) {
    try {
        await getDb().collection('appointments').doc(toFirestoreId(id)).update({
            status,
            updatedAt: new Date().toISOString()
        });
        log.info('db.appointment.statusUpdated', { id, status });
        return true;
    } catch (error) {
        log.error('db.appointment.statusUpdateFailed', { id, status, error: log.serializeError(error) });
        return false;
    }
}

module.exports = {
    // Tokens
    saveTokens,
    getTokens,
    hasAuthorizedCalendar,
    removeTokens,
    
    // Appointments
    saveAppointment,
    getAppointments,
    getAppointmentById,
    getAppointmentsByStylist,
    deleteAppointment,
    updateAppointmentStatus,
    getSettings
};
