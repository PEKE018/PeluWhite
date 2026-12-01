const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');

// Clave fija para el único profesional
const TOKEN_KEY = process.env.PRIMARY_STYLIST_KEY || 'demo-primary';
const log = require('../utils/logger');
const { 
    saveAppointment, 
    getAppointments, 
    getAppointmentById,
    deleteAppointment,
    updateAppointmentStatus,
    getSettings
} = require('../utils/db');
const { 
    createCalendarEvent,
    deleteCalendarEvent,
    getAuthorizedClient
} = require('../utils/googleAuth');

/**
 * Validate email format
 */
function isValidEmail(email) {
    if (!email) return true; // Email es opcional
    
    // Regex mejorado para validación de email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
}

function getMinBookingNoticeHours(settings) {
    const value = Number(settings?.minBookingNoticeHours);
    return Number.isFinite(value) && value >= 0 ? value : 2;
}

function getAppointmentDateTime(date, time) {
    const [year, month, day] = date.split('-');
    const [hours, minutes] = time.split(':');
    
    const yearInt = parseInt(year);
    const monthInt = parseInt(month) - 1; // JavaScript months are 0-indexed
    const dayInt = parseInt(day);
    const hoursInt = parseInt(hours);
    const minutesInt = parseInt(minutes);
    
    // The date/time come from Argentina (UTC-3)
    // To convert Argentina time to UTC: add 3 hours
    // Example: 17:00 Argentina = 20:00 UTC
    // This creates a UTC date that correctly represents the appointment time
    return new Date(Date.UTC(yearInt, monthInt, dayInt, hoursInt + 3, minutesInt, 0));
}

/**
 * Calculate minutes from now until appointment
 * Uses provided clientNowMs as the reference point (from client's clock)
 */
function getMinutesUntilAppointment(appointmentDateTime, referenceTimeMs) {
    return (appointmentDateTime.getTime() - referenceTimeMs) / (1000 * 60);
}

/**
 * Helper: Create calendar event for appointment.
 * Devuelve { eventId, reason, error }:
 *   - eventId: id del evento creado (o null)
 *   - reason: 'ok' | 'not_authorized' | 'refresh_failed' | 'calendar_error'
 *   - error: descripción corta del problema (sin datos sensibles)
 */
async function createAppointmentCalendarEvent(appointment) {
    const { date, time, duration = 30 } = appointment;
    
    try {
        // Cliente OAuth con tokens guardados (renueva el access token si venció)
        const { auth } = await getAuthorizedClient(TOKEN_KEY);
        
        // Parse date and time
        const [year, month, day] = date.split('-');
        const [hours, minutes] = time.split(':');
        
        // Formato Google Calendar: YYYY-MM-DDTHH:mm:ss (con timeZone Argentina aparte)
        const startISO = `${year}-${month}-${day}T${hours}:${minutes}:00`;
        
        // Calculate end time
        const startDate = new Date(year, month - 1, day, parseInt(hours), parseInt(minutes));
        const endDate = new Date(startDate.getTime() + duration * 60000);
        const endHours = String(endDate.getHours()).padStart(2, '0');
        const endMinutes = String(endDate.getMinutes()).padStart(2, '0');
        const endISO = `${year}-${month}-${day}T${endHours}:${endMinutes}:00`;
        
        const eventDetails = {
            summary: `${appointment.serviceName} - ${appointment.clientName}`,
            description: `Cliente: ${appointment.clientName}\nTeléfono: ${appointment.clientPhone}\nEmail: ${appointment.clientEmail || 'No especificado'}\nServicio: ${appointment.serviceName}\nPrecio: $${appointment.price}`,
            start: {
                dateTime: startISO,
                timeZone: 'America/Argentina/Buenos_Aires'
            },
            end: {
                dateTime: endISO,
                timeZone: 'America/Argentina/Buenos_Aires'
            },
            attendees: appointment.clientEmail ? [{ email: appointment.clientEmail }] : []
        };
        
        log.info('appointment.calendar.creating', { id: appointment.id, startISO, endISO, durationMin: duration });
        
        const event = await createCalendarEvent(auth, eventDetails);
        
        log.info('appointment.calendar.created', { id: appointment.id, eventId: event.id });
        return { eventId: event.id, reason: 'ok', error: null };
        
    } catch (error) {
        if (error.code === 'NO_TOKENS') {
            log.warn('appointment.calendar.skipped', { id: appointment.id, why: 'El calendario no está conectado (no hay refresh_token guardado)' });
            return { eventId: null, reason: 'not_authorized', error: 'Calendar not connected' };
        }
        
        const reason = error.refreshFailed ? 'refresh_failed' : 'calendar_error';
        log.error('appointment.calendar.failed', {
            id: appointment.id,
            reason,
            date: appointment.date,
            time: appointment.time,
            error: log.serializeError(error)
        });
        const googleError = error.response && error.response.data && (error.response.data.error_description || error.response.data.error);
        return {
            eventId: null,
            reason,
            error: typeof googleError === 'string' ? googleError : (googleError && googleError.message) || error.message
        };
    }
}

/**
 * POST /api/appointments
 * Create a new appointment and add to Google Calendar
 */
router.post('/', async (req, res) => {
    const appointmentData = req.body;
    
    log.info('appointment.create.request', {
        reqId: req.requestId,
        id: appointmentData && appointmentData.id,
        serviceId: appointmentData && appointmentData.serviceId,
        stylistId: appointmentData && appointmentData.stylistId,
        date: appointmentData && appointmentData.date,
        time: appointmentData && appointmentData.time,
        hasEmail: !!(appointmentData && appointmentData.clientEmail)
    });
    
    // Validate required fields
    const required = ['clientName', 'clientPhone', 'serviceId', 'serviceName', 'stylistId', 'stylistName', 'date', 'time', 'price'];
    const missing = required.filter(field => !appointmentData[field]);
    
    if (missing.length > 0) {
        log.warn('appointment.create.invalid', { reqId: req.requestId, missing });
        return res.status(400).json({ 
            error: `Missing required fields: ${missing.join(', ')}` 
        });
    }
    
    // Validate email format if provided
    if (appointmentData.clientEmail && !isValidEmail(appointmentData.clientEmail)) {
        log.warn('appointment.create.invalidEmail', { reqId: req.requestId });
        return res.status(400).json({ 
            error: 'Invalid email format',
            email: appointmentData.clientEmail
        });
    }
    
    try {
        const settings = await getSettings();
        const minBookingNoticeHours = getMinBookingNoticeHours(settings);
        const minBookingNoticeMinutes = minBookingNoticeHours * 60;
        const appointmentDateTime = getAppointmentDateTime(appointmentData.date, appointmentData.time);

        if (Number.isNaN(appointmentDateTime.getTime())) {
            log.warn('appointment.create.invalidDate', { reqId: req.requestId, date: appointmentData.date, time: appointmentData.time });
            return res.status(400).json({
                error: 'Fecha u hora inválida'
            });
        }

        // Use client's current time for consistent validation
        // This prevents timezone issues between client and server
        const referenceTimeMs = appointmentData.clientNowMs || Date.now();
        
        // Calculate minutes until appointment using client's time reference
        const minutesUntilAppointment = getMinutesUntilAppointment(appointmentDateTime, referenceTimeMs);
        
        // Validate minimum notice period (simple: compare minutes)
        if (minutesUntilAppointment < minBookingNoticeMinutes) {
            log.warn('appointment.create.tooSoon', { reqId: req.requestId, minutesUntilAppointment: Math.round(minutesUntilAppointment), requiredMinutes: minBookingNoticeMinutes });
            return res.status(400).json({
                error: `No se pueden reservar turnos con menos de ${minBookingNoticeHours} horas de anticipación`
            });
        }

        // Generate appointment ID
        const appointment = {
            id: appointmentData.id || uuidv4(),
            ...appointmentData,
            status: 'confirmed',
            calendarEventId: null,
            createdAt: new Date().toISOString()
        };
        
        // Try to create calendar event
        const calendarResult = await createAppointmentCalendarEvent(appointment);
        const eventId = calendarResult.eventId;
        
        if (eventId) {
            appointment.calendarEventId = eventId;
        }
        
        // Save appointment (now async)
        await saveAppointment(appointment);
        
        log.info('appointment.create.done', {
            reqId: req.requestId,
            id: appointment.id,
            calendarCreated: !!eventId,
            calendarReason: calendarResult.reason
        });
        
        res.json({ 
            success: true,
            appointment,
            calendarCreated: !!eventId,
            calendarReason: calendarResult.reason,
            calendarError: calendarResult.error,
            message: eventId 
                ? 'Appointment created and added to calendar' 
                : 'Appointment created (calendar not connected)'
        });
        
    } catch (error) {
        log.error('appointment.create.failed', { reqId: req.requestId, error: log.serializeError(error) });
        res.status(500).json({ 
            error: 'Failed to create appointment',
            message: error.message 
        });
    }
});

/**
 * GET /api/appointments
 * Get all appointments
 */
router.get('/', async (req, res) => {
    try {
        const appointments = await getAppointments();
        res.json(appointments);
    } catch (error) {
        log.error('appointment.list.failed', { reqId: req.requestId, error: log.serializeError(error) });
        res.status(500).json({ error: error.message });
    }
});

/**
 * GET /api/appointments/:id
 * Get appointment by ID
 */
router.get('/:id', async (req, res) => {
    try {
        const appointment = await getAppointmentById(req.params.id);
        
        if (!appointment) {
            return res.status(404).json({ error: 'Appointment not found' });
        }
        
        res.json(appointment);
    } catch (error) {
        log.error('appointment.get.failed', { reqId: req.requestId, error: log.serializeError(error) });
        res.status(500).json({ error: error.message });
    }
});

/**
 * DELETE /api/appointments/:id
 * Cancel appointment and delete from calendar
 */
router.delete('/:id', async (req, res) => {
    const { id } = req.params;
    log.info('appointment.cancel.request', { reqId: req.requestId, id });
    
    try {
        const appointment = await getAppointmentById(id);
        
        if (!appointment) {
            log.warn('appointment.cancel.notFound', { reqId: req.requestId, id });
            return res.status(404).json({ error: 'Appointment not found' });
        }
        
        let calendarDeleted = false;
        let calendarNote = appointment.calendarEventId ? null : 'El turno no tiene evento de Calendar asociado';
        
        // Delete from calendar if event exists
        if (appointment.calendarEventId) {
            try {
                const { auth } = await getAuthorizedClient(TOKEN_KEY);
                await deleteCalendarEvent(auth, appointment.calendarEventId);
                calendarDeleted = true;
            } catch (calendarError) {
                const status = calendarError.response && calendarError.response.status;
                if (calendarError.code === 'NO_TOKENS') {
                    calendarNote = 'Calendar no conectado: no se pudo borrar el evento';
                } else if (status === 404 || status === 410) {
                    calendarDeleted = true; // ya estaba borrado en Calendar
                    calendarNote = 'El evento ya no existía en Calendar';
                    log.warn('appointment.cancel.eventAlreadyGone', { reqId: req.requestId, id, eventId: appointment.calendarEventId, status });
                } else {
                    calendarNote = 'Error al borrar el evento de Calendar';
                    log.error('appointment.cancel.calendarFailed', { reqId: req.requestId, id, error: log.serializeError(calendarError) });
                }
                // Continue with database deletion even if calendar fails
            }
        }
        
        // Delete from database
        const deleted = await deleteAppointment(id);
        
        if (deleted) {
            log.info('appointment.cancel.done', { reqId: req.requestId, id, calendarDeleted, calendarNote });
            return res.json({ 
                success: true,
                calendarDeleted,
                calendarNote,
                message: 'Appointment cancelled and removed'
            });
        } else {
            log.error('appointment.cancel.dbFailed', { reqId: req.requestId, id });
            return res.status(500).json({
                error: 'Failed to delete appointment'
            });
        }
        
    } catch (error) {
        log.error('appointment.cancel.failed', { reqId: req.requestId, id, error: log.serializeError(error) });
        return res.status(500).json({ 
            error: 'Internal server error',
            message: error.message
        });
    }
});

/**
 * PATCH /api/appointments/:id/status
 * Cambia el estado de un turno desde el panel admin (confirmed | completed | pending).
 * Para cancelar se usa DELETE, que además borra el evento de Calendar.
 */
router.patch('/:id/status', async (req, res) => {
    const { id } = req.params;
    const { status } = req.body || {};
    const allowed = ['pending', 'confirmed', 'completed'];
    
    log.info('appointment.status.request', { reqId: req.requestId, id, status });
    
    if (!allowed.includes(status)) {
        log.warn('appointment.status.invalid', { reqId: req.requestId, id, status });
        return res.status(400).json({ error: `Estado inválido. Valores permitidos: ${allowed.join(', ')} (para cancelar usá DELETE)` });
    }
    
    try {
        const appointment = await getAppointmentById(id);
        if (!appointment) {
            log.warn('appointment.status.notFound', { reqId: req.requestId, id });
            return res.status(404).json({ error: 'Appointment not found' });
        }
        
        const ok = await updateAppointmentStatus(id, status);
        if (!ok) {
            return res.status(500).json({ error: 'Failed to update appointment status' });
        }
        
        log.info('appointment.status.done', { reqId: req.requestId, id, from: appointment.status, to: status });
        return res.json({ success: true, id, status });
    } catch (error) {
        log.error('appointment.status.failed', { reqId: req.requestId, id, error: log.serializeError(error) });
        return res.status(500).json({ error: 'Internal server error', message: error.message });
    }
});

module.exports = router;
