const express = require('express');
const router = express.Router();
const { 
    createCalendarEvent,
    deleteCalendarEvent,
    updateCalendarEvent,
    getAuthorizedClient
} = require('../utils/googleAuth');
const log = require('../utils/logger');

// Clave fija para el único profesional
const TOKEN_KEY = process.env.PRIMARY_STYLIST_KEY || 'demo-primary';

/**
 * Helper: Get authenticated client (always uses fixed token key)
 */
async function getAuthClientForStylist(stylistId) {
    const { auth } = await getAuthorizedClient(TOKEN_KEY);
    return auth;
}

/**
 * POST /api/calendar/create-event
 * Create a calendar event for a stylist
 */
router.post('/create-event', async (req, res) => {
    const { 
        stylistId, 
        summary, 
        description, 
        startDateTime, 
        endDateTime,
        attendees 
    } = req.body;
    
    if (!stylistId || !summary || !startDateTime || !endDateTime) {
        return res.status(400).json({ 
            error: 'Missing required fields: stylistId, summary, startDateTime, endDateTime' 
        });
    }
    
    try {
        const auth = await getAuthClientForStylist(stylistId);
        
        const eventDetails = {
            summary,
            description: description || '',
            startDateTime,
            endDateTime,
            attendees: attendees || []
        };
        
        const event = await createCalendarEvent(auth, eventDetails);
        
        res.json({ 
            success: true,
            eventId: event.id,
            htmlLink: event.htmlLink,
            message: 'Calendar event created successfully'
        });
        
    } catch (error) {
        log.error('calendar.route.createFailed', { error: log.serializeError(error) });
        res.status(500).json({ 
            error: 'Failed to create calendar event',
            message: error.message 
        });
    }
});

/**
 * DELETE /api/calendar/delete-event
 * Delete a calendar event
 */
router.delete('/delete-event', async (req, res) => {
    const { stylistId, eventId } = req.body;
    
    if (!stylistId || !eventId) {
        return res.status(400).json({ 
            error: 'Missing required fields: stylistId, eventId' 
        });
    }
    
    try {
        const auth = await getAuthClientForStylist(stylistId);
        await deleteCalendarEvent(auth, eventId);
        
        res.json({ 
            success: true,
            message: 'Calendar event deleted successfully'
        });
        
    } catch (error) {
        log.error('calendar.route.deleteFailed', { error: log.serializeError(error) });
        res.status(500).json({ 
            error: 'Failed to delete calendar event',
            message: error.message 
        });
    }
});

/**
 * PUT /api/calendar/update-event
 * Update a calendar event
 */
router.put('/update-event', async (req, res) => {
    const { 
        stylistId, 
        eventId, 
        summary, 
        description, 
        startDateTime, 
        endDateTime,
        attendees 
    } = req.body;
    
    if (!stylistId || !eventId) {
        return res.status(400).json({ 
            error: 'Missing required fields: stylistId, eventId' 
        });
    }
    
    try {
        const auth = await getAuthClientForStylist(stylistId);
        
        const eventDetails = {
            summary,
            description,
            startDateTime,
            endDateTime,
            attendees
        };
        
        const event = await updateCalendarEvent(auth, eventId, eventDetails);
        
        res.json({ 
            success: true,
            eventId: event.id,
            message: 'Calendar event updated successfully'
        });
        
    } catch (error) {
        log.error('calendar.route.updateFailed', { error: log.serializeError(error) });
        res.status(500).json({ 
            error: 'Failed to update calendar event',
            message: error.message 
        });
    }
});

module.exports = router;
