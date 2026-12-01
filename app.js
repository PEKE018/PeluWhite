// ============================================================
//  TURNOS — App principal (white label)
// ============================================================

(function () {
    'use strict';

    // ---------- CONFIGURACIÓN DEL NEGOCIO ----------
    // Toda la identidad y los datos comerciales viven en config.js.
    const CFG = window.ATELIER_CONFIG || {};
    const BRAND = CFG.brand || { name: 'Atelier Violeta' };
    const DEMO = CFG.demoMode === true;
    // Prefijo de almacenamiento propio: los datos de la demo nunca se mezclan con
    // los de otra instalación (ni con las claves "pelu_..." de la versión anterior).
    const DATA_PREFIX = (CFG.storageNamespace || 'turnos') + '_';

    // ---------- BACKEND CONFIGURATION ----------
    // El backend corre como Cloud Function de Firebase y se publica en el mismo dominio
    // del sitio mediante una rewrite de Hosting (/api/** -> función "api").
    // En modo demo NO se llama: las reservas quedan en localStorage aislado.
    const BACKEND_URL = '/api';

    // ---------- LOGS / DIAGNÓSTICO ----------
    // Todas las llamadas al backend pasan por apiFetch: deja en consola qué se pidió,
    // qué respondió el servidor y cuánto tardó. El X-Request-Id que se muestra sirve para
    // buscar esa misma llamada en `firebase functions:log`.
    function summarizeBody(body) {
        if (!body || typeof body !== 'string') return undefined;
        try {
            const b = JSON.parse(body);
            return {
                id: b.id, status: b.status, serviceId: b.serviceId, stylistId: b.stylistId,
                date: b.date, time: b.time, hasEmail: !!b.clientEmail
            };
        } catch (e) {
            return '(cuerpo no JSON)';
        }
    }

    async function apiFetch(path, options = {}, logOptions = {}) {
        // Red de seguridad: en la demo ninguna llamada debe llegar a un backend real.
        if (DEMO) {
            throw new Error('Las llamadas al backend están desactivadas en el modo demostración.');
        }
        const method = (options.method || 'GET').toUpperCase();
        const url = `${BACKEND_URL}${path}`;
        const started = performance.now();
        if (!logOptions.quiet) {
            console.log(`🌐 [API] → ${method} ${url}`, summarizeBody(options.body) || '');
        }
        try {
            const response = await fetch(url, options);
            const ms = Math.round(performance.now() - started);
            const reqId = response.headers.get('X-Request-Id');
            if (response.ok) {
                if (!logOptions.quiet) console.log(`🌐 [API] ← ${response.status} ${method} ${url} (${ms} ms)${reqId ? ' reqId=' + reqId : ''}`);
            } else {
                let preview = '';
                try { preview = (await response.clone().text()).slice(0, 600); } catch (e) { /* sin cuerpo */ }
                console.warn(`🌐 [API] ← ${response.status} ${method} ${url} (${ms} ms)${reqId ? ' reqId=' + reqId : ''}\nRespuesta del servidor: ${preview}`);
            }
            return response;
        } catch (error) {
            console.error(`🌐 [API] ✖ Falló la conexión ${method} ${url} (${Math.round(performance.now() - started)} ms): ${error.message}\n` +
                `   ¿Está desplegada la función "api"? Probá abrir ${location.origin}${BACKEND_URL}/health`);
            throw error;
        }
    }

    // Errores no capturados: quedan registrados con el prefijo [Turnos]
    window.addEventListener('error', (e) => {
        console.error('[Turnos] ✖ Error no capturado:', e.message, `(${e.filename}:${e.lineno}:${e.colno})`);
    });
    window.addEventListener('unhandledrejection', (e) => {
        console.error('[Turnos] ✖ Promesa rechazada sin capturar:', e.reason && (e.reason.message || e.reason));
    });

    // Diagnóstico desde la consola del navegador: escribí  debugBackend()  o  debugBackend(true)
    // (true = además prueba la conexión real con Google Calendar).
    window.debugBackend = async function (testCalendar) {
        if (DEMO) {
            console.info('[Demo] El diagnóstico del backend no está disponible en modo demostración.');
            return null;
        }
        console.log('🔎 [Turnos] Diagnóstico del backend...');
        try {
            const res = await apiFetch(`/debug${testCalendar ? '?calendar=1' : ''}`);
            const report = await res.json();
            console.log('🔎 [Turnos] Informe completo:', report);
            if (report.problems && report.problems.length) {
                console.warn('⚠️ [Turnos] Problemas detectados:\n - ' + report.problems.join('\n - '));
            } else {
                console.log('✅ [Turnos] Sin problemas detectados.');
            }
            return report;
        } catch (error) {
            console.error('🔎 [Turnos] No se pudo obtener el diagnóstico:', error.message);
        }
    };

    // ---------- DEFAULT DATA ----------
    const POLICY = CFG.policies || {};

    // Convierte la configuración de horarios en un mapa por día de la semana.
    function buildHoursByDay(config) {
        const map = {};
        (config.hours || []).forEach(block => {
            const closed = block.closed || !block.open || !block.close;
            (block.days || []).forEach(day => {
                map[day] = closed ? null : { open: block.open, close: block.close };
            });
        });
        return map;
    }

    const DEFAULT_SETTINGS = {
        shopName: BRAND.name || 'Atelier Violeta',
        adminPassword: (CFG.demo && CFG.demo.adminPassword) || 'admin123',
        openTime: '09:00',
        closeTime: '19:00',
        intervalMinutes: POLICY.appointmentIntervalMinutes || 30,
        minBookingNoticeHours: Number.isFinite(Number(POLICY.minBookingNoticeHours)) ? Number(POLICY.minBookingNoticeHours) : 2,
        minCancellationNoticeHours: Number.isFinite(Number(POLICY.minCancellationNoticeHours)) ? Number(POLICY.minCancellationNoticeHours) : 3,
        workingDays: [1, 2, 3, 4, 5, 6], // 0=Dom,1=Lun...6=Sáb
        // Horario por día: permite sábados más cortos sin duplicar lógica.
        hoursByDay: buildHoursByDay(CFG)
    };

    const DEFAULT_SERVICES = (CFG.services || []).map(service => ({ ...service }));

    const DEFAULT_STYLISTS = (CFG.stylists || []).map(stylist => ({ ...stylist }));

    // Devuelve el horario del día o null si el negocio no atiende ese día.
    function getDayHours(settings, dayOfWeek) {
        const perDay = settings && settings.hoursByDay;
        if (perDay && Object.prototype.hasOwnProperty.call(perDay, dayOfWeek)) {
            const dayHours = perDay[dayOfWeek];
            if (!dayHours) return null;
            return {
                open: dayHours.open || settings.openTime,
                close: dayHours.close || settings.closeTime
            };
        }
        return { open: settings.openTime, close: settings.closeTime };
    }

    // ---------- DATA LAYER (localStorage aislado) ----------
    function getData(key, fallback) {
        try {
            const raw = localStorage.getItem(DATA_PREFIX + key);
            return raw ? JSON.parse(raw) : fallback;
        } catch {
            return fallback;
        }
    }

    function setData(key, value) {
        localStorage.setItem(DATA_PREFIX + key, JSON.stringify(value));
    }

    async function syncCollectionToFirestore(collectionName, items) {
        if (DEMO || !window.db) return;

        const {
            collection,
            doc,
            getDocs,
            writeBatch
        } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');

        const snapshot = await getDocs(collection(window.db, collectionName));
        const batch = writeBatch(window.db);
        const nextIds = new Set();

        items.forEach(item => {
            const itemId = String(item.id);
            nextIds.add(itemId);
            batch.set(doc(window.db, collectionName, itemId), item);
        });

        snapshot.docs.forEach(existingDoc => {
            if (!nextIds.has(existingDoc.id)) {
                batch.delete(doc(window.db, collectionName, existingDoc.id));
            }
        });

        await batch.commit();
    }

    function getSettings() {
        return {
            ...DEFAULT_SETTINGS,
            ...getData('settings', {})
        };
    }
    function saveSettingsData(s) { setData('settings', s); }
    function getServices() { return getData('services', DEFAULT_SERVICES); }
    function saveServices(s, options) {
        setData('services', s);

        if (options?.syncRemote === false) return;

        syncCollectionToFirestore('services', s).catch(error => {
            console.error('Error saving services to Firestore:', error);
        });
    }
    function getStylists() { return getData('stylists', DEFAULT_STYLISTS); }
    function saveStylists(s, options) {
        setData('stylists', s);

        if (options?.syncRemote === false) return;

        syncCollectionToFirestore('stylists', s).catch(error => {
            console.error('Error saving stylists to Firestore:', error);
        });
    }
    function getAppointments() { return getData('appointments', []); }
    function saveAppointments(a) { setData('appointments', a); }
    function getBlocks() { return getData('blocks', []); }

    // ---------- DATOS FICTICIOS DE DEMOSTRACIÓN ----------
    function localDateString(date) {
        const pad = n => String(n).padStart(2, '0');
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    }

    function dateFromOffset(offset) {
        const date = new Date();
        date.setHours(12, 0, 0, 0);
        date.setDate(date.getDate() + Number(offset || 0));
        return date;
    }

    function isWorkingDay(date) {
        // Los domingos no se siembran: la demo cierra ese día.
        return date.getDay() !== 0;
    }

    function buildDemoAppointments() {
        const services = getServices();
        const stylists = getStylists();
        const today = localDateString(new Date());

        return (CFG.demoAppointments || []).reduce((list, item) => {
            const date = dateFromOffset(item.dayOffset);
            if (!isWorkingDay(date)) return list;

            const service = services.find(s => Number(s.id) === Number(item.serviceId));
            const stylist = stylists.find(s => Number(s.id) === Number(item.stylistId));
            if (!service || !stylist) return list;

            const dateStr = localDateString(date);
            list.push({
                id: 'demo-' + item.dayOffset + '-' + item.time.replace(':', '') + '-' + item.serviceId + '-' + item.stylistId,
                clientName: item.clientName,
                clientEmail: item.clientEmail,
                clientPhone: normalizePhone(item.clientPhone),
                serviceId: service.id,
                serviceName: service.name,
                stylistId: stylist.id,
                stylistName: stylist.name,
                date: dateStr,
                time: item.time,
                price: service.price,
                duration: service.duration,
                status: dateStr < today ? 'completed' : 'confirmed',
                createdAt: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9, 0, 0).toISOString(),
                isDemo: true
            });
            return list;
        }, []);
    }

    function buildDemoBlocks() {
        return (CFG.demoBlocks || []).reduce((list, item) => {
            const date = dateFromOffset(item.dayOffset);
            if (!isWorkingDay(date)) return list;
            list.push({
                id: 'demo-block-' + item.dayOffset + '-' + item.stylistId,
                stylistId: item.stylistId,
                date: localDateString(date),
                fullDay: !!item.fullDay,
                blockedTimes: (item.blockedTimes || []).slice(),
                isDemo: true
            });
            return list;
        }, []);
    }

    // Mantiene la demo con actividad sin pisar reservas futuras creadas por quien la prueba.
    function ensureDemoData() {
        if (!DEMO) return;

        const today = localDateString(new Date());
        const appointments = getAppointments();
        const hasUpcoming = appointments.some(a => a.date >= today && a.status !== 'cancelled');

        if (appointments.length === 0 || (CFG.demo?.refreshDemoData !== false && !hasUpcoming)) {
            saveAppointments(buildDemoAppointments());
            console.info('[Demo] Reservas ficticias generadas para la fecha actual.');
        }

        if (!getData('demo_seeded', false)) {
            saveBlocks(buildDemoBlocks(), { syncRemote: false });
            setData('demo_seeded', true);
        }
    }
    function saveBlocks(b, options) {
        setData('blocks', b);

        if (options?.syncRemote === false) return;

        syncCollectionToFirestore('blocks', b).catch(error => {
            console.error('Error saving blocks to Firestore:', error);
        });
    }

    // ---------- HELPERS ----------
    function $(id) { return document.getElementById(id); }

    function sanitize(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    function formatPrice(n) {
        return '$' + Number(n).toLocaleString('es-AR');
    }

    function formatDate(dateStr) {
        const [y, m, d] = dateStr.split('-');
        return d + '/' + m + '/' + y;
    }

    function generateId() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    }

    function getAppointmentDateTime(dateStr, timeStr) {
        const [year, month, day] = dateStr.split('-');
        const [hours, minutes] = timeStr.split(':');
        
        const yearInt = parseInt(year);
        const monthInt = parseInt(month) - 1; // JavaScript months are 0-indexed
        const dayInt = parseInt(day);
        const hoursInt = parseInt(hours);
        const minutesInt = parseInt(minutes);
        
        // The date/time are in Argentina timezone (UTC-3)
        // To convert Argentina time to UTC: add 3 hours
        // Example: 17:00 Argentina = 20:00 UTC
        // This creates a UTC date that correctly represents the appointment time
        return new Date(Date.UTC(yearInt, monthInt, dayInt, hoursInt + 3, minutesInt, 0));
    }

    function getMinBookingNoticeHours(settings = getSettings()) {
        const value = Number(settings.minBookingNoticeHours);
        return Number.isFinite(value) && value >= 0 ? value : DEFAULT_SETTINGS.minBookingNoticeHours;
    }

    function getMinCancellationNoticeHours(settings = getSettings()) {
        const value = Number(settings.minCancellationNoticeHours);
        return Number.isFinite(value) && value >= 0 ? value : DEFAULT_SETTINGS.minCancellationNoticeHours;
    }

    function getMinutesUntilAppointment(appointmentDateTime) {
        const now = new Date();
        return (appointmentDateTime.getTime() - now.getTime()) / (1000 * 60);
    }

    function getMinimumBookableDateTime(settings = getSettings()) {
        // Get current time
        const now = new Date();
        const minHours = getMinBookingNoticeHours(settings);
        // Calculate minimum bookable time by adding hours to current time
        return new Date(now.getTime() + minHours * 60 * 60 * 1000);
    }

    function canBookAppointment(dateStr, timeStr, settings = getSettings()) {
        const appointmentDateTime = getAppointmentDateTime(dateStr, timeStr);

        if (Number.isNaN(appointmentDateTime.getTime())) {
            return false;
        }

        const minHours = getMinBookingNoticeHours(settings);
        const minMinutes = minHours * 60;
        const minutesUntil = getMinutesUntilAppointment(appointmentDateTime);
        
        return minutesUntil >= minMinutes;
    }

    function canCancelAppointment(dateStr, timeStr, settings = getSettings()) {
        const appointmentDateTime = getAppointmentDateTime(dateStr, timeStr);
        const now = new Date();
        const minutesUntil = (appointmentDateTime.getTime() - now.getTime()) / (1000 * 60);
        return minutesUntil >= getMinCancellationNoticeHours(settings) * 60;
    }

    function getBookingNoticeMessage(settings = getSettings()) {
        const hours = getMinBookingNoticeHours(settings);
        const label = hours === 1 ? 'hora' : 'horas';
        return `Las reservas deben realizarse con al menos ${hours} ${label} de anticipación`;
    }

    function getCancellationNoticeMessage(settings = getSettings()) {
        const hours = getMinCancellationNoticeHours(settings);
        const label = hours === 1 ? 'hora' : 'horas';
        return `No se puede cancelar turnos con menos de ${hours} ${label} de anticipación`;
    }

    function updateBookingNoticeUI(settings = getSettings()) {
        const bookingNotice = $('booking-notice');
        if (bookingNotice) {
            bookingNotice.textContent = `${getBookingNoticeMessage(settings)}`;
        }
    }

    // Normalizar número de teléfono para búsquedas consistentes
    function normalizePhone(phone) {
        return String(phone || '').replace(/[\s\-\(\)]/g, '');
    }

    // Compara dos teléfonos ignorando formato y prefijos: "+54 9 351 712-3456",
    // "0351 7123456" y "3517123456" se consideran el mismo número. Si alguno tiene menos
    // de 10 dígitos (sin código de área) solo coincide cuando son exactamente iguales.
    function phonesMatch(a, b) {
        const da = String(a || '').replace(/\D/g, '');
        const db = String(b || '').replace(/\D/g, '');
        if (!da || !db) return false;
        if (da === db) return true;
        if (da.length >= 10 && db.length >= 10) {
            return da.slice(-10) === db.slice(-10);
        }
        return false;
    }

    // Enmascara un teléfono para los logs: 351***3456
    function maskPhone(phone) {
        const d = String(phone || '').replace(/\D/g, '');
        return d.length <= 6 ? '***' : d.slice(0, 3) + '***' + d.slice(-4);
    }

    // Update UI elements when settings change (e.g., shop name from another device)
    function updateSettingsUI(settings) {
        // Update shop name in header (visible to all)
        if (settings.shopName) {
            const shopNameDisplay = $('shop-name-display');
            const footerShopName = $('footer-shop-name');
            if (shopNameDisplay) shopNameDisplay.textContent = sanitize(settings.shopName);
            if (footerShopName) footerShopName.textContent = sanitize(settings.shopName);
            document.title = sanitize(settings.shopName) + ' — Turnos';
        }
        
        // Update admin panel form if it's open
        const shopNameField = $('setting-shop-name');
        if (shopNameField && shopNameField.value !== settings.shopName) {
            shopNameField.value = settings.shopName || '';
        }
    }

    function showToast(msg, type) {
        const existing = document.querySelector('.toast');
        if (existing) existing.remove();
        const toast = document.createElement('div');
        toast.className = 'toast' + (type ? ' toast-' + type : '');
        toast.textContent = msg;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 3000);
    }

    const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    let firestoreUnsubscribers = [];
    let realtimeSyncInitialized = false;

    function isSameData(left, right) {
        return JSON.stringify(left) === JSON.stringify(right);
    }

    function normalizeAppointments(appointments) {
        return appointments.map(apt => ({
            ...apt,
            clientPhone: normalizePhone(apt.clientPhone)
        }));
    }

    function syncServicesFromRemote(services) {
        const nextServices = services || [];
        const oldServices = getServices();
        if (isSameData(oldServices, nextServices)) return false;

        saveServices(nextServices, { syncRemote: false });
        renderServices();
        if ($('services-tbody')) renderAdminServices();
        return true;
    }

    function syncStylistsFromRemote(stylists) {
        const nextStylists = stylists || [];
        const oldStylists = getStylists();
        if (isSameData(oldStylists, nextStylists)) return false;

        saveStylists(nextStylists, { syncRemote: false });

        const stylistStep = $('step-stylist');
        if (stylistStep && !stylistStep.classList.contains('hidden')) {
            renderStylists();
        }

        if ($('stylists-tbody')) renderAdminStylists();
        if ($('availability-stylist')) populateAvailabilityStylistDropdown();
        renderCalendar();
        return true;
    }

    function syncSettingsFromRemote(settings) {
        const nextSettings = {
            ...DEFAULT_SETTINGS,
            ...(settings || {})
        };
        const oldSettings = getSettings();

        updateSettingsUI(nextSettings);
        updateBookingNoticeUI(nextSettings);

        if (isSameData(oldSettings, nextSettings)) {
            if ($('working-days-checks')) loadSettingsForm();
            return false;
        }

        console.log('🔄 Settings updated from Firestore');
        saveSettingsData(nextSettings);
        updateSettingsUI(nextSettings);
        renderCalendar();
        if ($('working-days-checks')) loadSettingsForm();
        if ($('availability-calendar-wrapper') && !$('availability-calendar-wrapper').classList.contains('hidden')) {
            renderAvailabilityCalendarDays();
        }
        return true;
    }

    function syncAppointmentsFromRemote(appointments) {
        const nextAppointments = normalizeAppointments(appointments || []);
        const oldAppointments = getAppointments();
        if (isSameData(oldAppointments, nextAppointments)) return false;

        console.log('📝 Appointments updated from Firestore');
        saveAppointments(nextAppointments);
        renderCalendar();
        if ($('appointments-tbody')) renderAdminAppointments();
        if ($('availability-calendar-wrapper') && !$('availability-calendar-wrapper').classList.contains('hidden')) {
            renderAvailabilityCalendarDays();
        }
        return true;
    }

    function syncBlocksFromRemote(blocks) {
        const nextBlocks = blocks || [];
        const oldBlocks = getBlocks();
        if (isSameData(oldBlocks, nextBlocks)) return false;

        saveBlocks(nextBlocks, { syncRemote: false });
        renderCalendar();
        if ($('availability-calendar-wrapper') && !$('availability-calendar-wrapper').classList.contains('hidden')) {
            renderAvailabilityCalendarDays();
            renderBlocksList();
        }
        return true;
    }

    async function setupRealtimeFirestoreSync() {
        if (DEMO || !window.db || realtimeSyncInitialized) return;

        try {
            const { collection, onSnapshot } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');

            const subscribe = (collectionName, handler) => {
                const unsubscribe = onSnapshot(
                    collection(window.db, collectionName),
                    snapshot => {
                        const docs = snapshot.docs.map(doc => doc.data());
                        console.log(`⚡ [Firestore] ${collectionName}: ${docs.length} documentos (desde ${snapshot.metadata.fromCache ? 'caché local' : 'el servidor'}${snapshot.metadata.hasPendingWrites ? ', con cambios pendientes' : ''})`);
                        handler(docs);
                    },
                    error => {
                        console.error(`⚡ [Firestore] ✖ Error de sincronización en "${collectionName}": ${error.code || ''} ${error.message}\n   Si dice permission-denied: revisá firestore.rules y desplegalas (firebase deploy --only firestore).`);
                    }
                );

                firestoreUnsubscribers.push(unsubscribe);
            };

            subscribe('services', syncServicesFromRemote);
            subscribe('stylists', syncStylistsFromRemote);
            subscribe('settings', docs => syncSettingsFromRemote(docs[0] || DEFAULT_SETTINGS));
            subscribe('appointments', syncAppointmentsFromRemote);
            subscribe('blocks', syncBlocksFromRemote);

            realtimeSyncInitialized = true;
            console.log('⚡ Realtime Firestore sync enabled');
        } catch (error) {
            console.error('Could not start realtime Firestore sync:', error.message);
        }
    }

    // ---------- FIRESTORE SYNC ----------
    async function loadFromFirestore() {
        try {
            if (DEMO || !window.db) return; // Demo aislada o Firestore no disponible
            
            const { getDocs, collection } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
            
            let dataChanged = false;
            
            // Load services
            const servicesSnapshot = await getDocs(collection(window.db, 'services'));
            const services = servicesSnapshot.docs.map(doc => doc.data());
            dataChanged = syncServicesFromRemote(services) || dataChanged;
            
            // Load stylists
            const stylistsSnapshot = await getDocs(collection(window.db, 'stylists'));
            const stylists = stylistsSnapshot.docs.map(doc => doc.data());
            dataChanged = syncStylistsFromRemote(stylists) || dataChanged;
            
            // Load settings - ALWAYS sync to keep cross-device updated
            const settingsSnapshot = await getDocs(collection(window.db, 'settings'));
            if (!settingsSnapshot.empty) {
                const firestoreSettings = settingsSnapshot.docs.map(doc => doc.data());
                if (firestoreSettings.length > 0) {
                    dataChanged = syncSettingsFromRemote(firestoreSettings[0]) || dataChanged;
                }
            }
            
            // Load appointments - ALWAYS sync to keep cross-device updated
            const appointmentsSnapshot = await getDocs(collection(window.db, 'appointments'));
            const appointments = appointmentsSnapshot.docs.map(doc => doc.data());
            dataChanged = syncAppointmentsFromRemote(appointments) || dataChanged;

            // Load blocks
            const blocksSnapshot = await getDocs(collection(window.db, 'blocks'));
            const blocks = blocksSnapshot.docs.map(doc => doc.data());
            dataChanged = syncBlocksFromRemote(blocks) || dataChanged;
            
            // Re-render if data changed (e.g., new services/stylists/appointments added)
            if (dataChanged) {
                console.log('📦 Data updated from Firestore, refreshing UI...');
            }
        } catch (error) {
            console.log('Firestore sync not available, using localStorage cache');
        }
    }

    // Sincronizar solo appointments desde Firestore (para búsquedas por teléfono)
    async function syncAppointmentsFromFirestore() {
        try {
            if (DEMO || !window.db) return;
            
            const { getDocs, collection } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
            const appointmentsSnapshot = await getDocs(collection(window.db, 'appointments'));
            
            const appointments = appointmentsSnapshot.docs.map(doc => doc.data());
            if (syncAppointmentsFromRemote(appointments)) {
                console.log('📝 Synced appointments from Firestore');
            }
        } catch (error) {
            console.error(`📝 [Turnos] ✖ No se pudieron leer los turnos de Firestore: ${error.code || ''} ${error.message}\n   Si dice permission-denied: las reglas de Firestore publicadas no permiten leer "appointments" (firebase deploy --only firestore).`);
        }
    }

    // ---------- BOOKING STATE ----------
    let bookingState = {
        serviceId: null,
        stylistId: null,
        date: null,
        time: null
    };

    // ============================================================
    //  CLIENT — BOOKING FLOW
    // ============================================================

    // ===== CALENDAR STATE =====
    let calendarDate = new Date();
    
    // Indicador de progreso de la reserva (pasos visibles en la página pública).
    function updateBookingProgress(stepId) {
        const items = document.querySelectorAll('#booking-progress li');
        if (!items.length) return;
        const order = ['step-service', 'step-stylist', 'step-datetime', 'step-client'];
        const current = stepId === 'step-confirmation' ? order.length : Math.max(0, order.indexOf(stepId));
        items.forEach((item, index) => {
            item.classList.toggle('is-active', index === current);
            item.classList.toggle('is-done', index < current);
        });
    }

    function initClient() {
        ensureDemoData();

        // Migrate: Normalize existing phone numbers in localStorage
        const appointments = getAppointments();
        const hasNonNormalizedPhone = appointments.some(a => 
            a.clientPhone && a.clientPhone !== normalizePhone(a.clientPhone)
        );
        if (hasNonNormalizedPhone) {
            console.log('🔄 Normalizing phone numbers in existing appointments...');
            const normalized = appointments.map(apt => ({
                ...apt,
                clientPhone: normalizePhone(apt.clientPhone)
            }));
            saveAppointments(normalized);
        }

        const settings = getSettings();
        $('shop-name-display').textContent = settings.shopName;
        $('footer-shop-name').textContent = settings.shopName;
        $('footer-year').textContent = new Date().getFullYear();
        document.title = settings.shopName + ' — Turnos';
        updateBookingNoticeUI(settings);

        // Initialize custom calendar
        const today = new Date().toISOString().split('T')[0];
        $('booking-date').value = today;
        renderCalendar();

        renderServices();
        
        // Only reset booking if not already on a step
        const visibleStep = document.querySelector('#app-client .step:not(.hidden)');
        if (!visibleStep || visibleStep.id === 'step-service') {
            resetBooking();
        } else {
            updateBookingProgress(visibleStep.id);
        }
    }
    
    // ===== CUSTOM CALENDAR FUNCTIONS =====
    function renderCalendar() {
        const year = calendarDate.getFullYear();
        const month = calendarDate.getMonth();
        const settings = getSettings();
        
        // Update header
        const monthNames = [
            'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
            'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
        ];
        $('calendar-month-year').textContent = `${monthNames[month]} ${year}`;
        
        // Get first and last day of month
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);
        const daysInMonth = lastDay.getDate();
        const startingDayOfWeek = firstDay.getDay();
        
        // Get today for comparison
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        // Get selected date
        const selectedDateStr = $('booking-date').value;
        const selectedDate = selectedDateStr ? new Date(selectedDateStr + 'T00:00:00') : null;
        
        // Get blocks for selected stylist (if any)
        const blocks = bookingState.stylistId ? getBlocks().filter(b => b.stylistId === bookingState.stylistId) : [];
        const blockedFullDays = new Set(blocks.filter(b => b.fullDay).map(b => b.date));
        
        // Generate calendar days
        const calendarDays = $('calendar-days');
        calendarDays.innerHTML = '';
        
        // Add empty cells for days before month starts
        for (let i = 0; i < startingDayOfWeek; i++) {
            const emptyDay = document.createElement('div');
            emptyDay.className = 'calendar-day empty';
            calendarDays.appendChild(emptyDay);
        }
        
        // Add days of the month
        for (let day = 1; day <= daysInMonth; day++) {
            const dayDate = new Date(year, month, day);
            dayDate.setHours(0, 0, 0, 0);
            const dayOfWeek = dayDate.getDay();
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            
            const dayElement = document.createElement('div');
            dayElement.className = 'calendar-day';
            dayElement.textContent = day;
            
            // Check if day is in the past
            if (dayDate < today) {
                dayElement.classList.add('disabled');
            }
            // Check if it's a working day
            else if (!settings.workingDays.includes(dayOfWeek)) {
                dayElement.classList.add('disabled');
            }
            // Check if day is fully blocked by the stylist
            else if (blockedFullDays.has(dateStr)) {
                dayElement.classList.add('disabled');
            }
            // Check if it's today
            else if (dayDate.getTime() === today.getTime()) {
                dayElement.classList.add('today');
            }
            
            // Check if it's selected
            if (selectedDate && dayDate.getTime() === selectedDate.getTime()) {
                dayElement.classList.add('selected');
            }
            
            // Add click handler if not disabled
            if (!dayElement.classList.contains('disabled')) {
                dayElement.onclick = () => selectDate(year, month, day);
            }
            
            calendarDays.appendChild(dayElement);
        }
    }
    
    window.changeMonth = function(offset) {
        calendarDate.setMonth(calendarDate.getMonth() + offset);
        renderCalendar();
    };
    
    function selectDate(year, month, day) {
        // Format date as YYYY-MM-DD
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        $('booking-date').value = dateStr;
        
        // Update calendar UI
        renderCalendar();
        
        // Trigger time slots update
        onDateChange();
    }

    function renderServices() {
        const services = getServices();
        const container = $('services-list');
        if (services.length === 0) {
            container.innerHTML = '<div class="empty-state"><div class="empty-state-icon"><svg viewBox="0 0 24 24" width="48" height="48" fill="currentColor"><path d="M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64zM6 8c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm0 12c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm6-7.5c-.28 0-.5-.22-.5-.5s.22-.5.5-.5.5.22.5.5-.22.5-.5.5zM19 3l-6 6 2 2 7-7V3z"/></svg></div><p>No hay servicios disponibles</p></div>';
            return;
        }
        container.innerHTML = services.map(s => `
            <div class="card ${s.image ? 'has-image' : ''}" data-id="${s.id}" onclick="selectService(${s.id})">
                ${s.image ? `<div class="card-image" style="background-image:url('${s.image}');"></div>` : ''}
                <div class="card-content">
                    ${s.tag ? `<span class="service-tag">${sanitize(s.tag)}</span>` : ''}
                    <div class="card-name">${sanitize(s.name)}</div>
                    ${s.description ? `<div class="card-description">${sanitize(s.description)}</div>` : ''}
                    <div class="card-footer">
                        <span class="card-detail">${s.duration} min</span>
                        <span class="card-price">${formatPrice(s.price)}</span>
                    </div>
                </div>
            </div>
        `).join('');
    }

    window.selectService = function (id) {
        bookingState.serviceId = id;
        // Mark selected
        document.querySelectorAll('#services-list .card').forEach(c => {
            c.classList.toggle('selected', Number(c.dataset.id) === id);
        });
        
        // Check if there's only one active stylist
        const activeStylists = getStylists().filter(s => s.active);
        
        if (activeStylists.length === 1) {
            // Auto-select the only stylist and skip to datetime
            bookingState.stylistId = activeStylists[0].id;
            updateDateTimeTitle(activeStylists[0].name);
            renderTimeSlots();
            goToStep('step-datetime');
        } else if (activeStylists.length === 0) {
            // No stylists available
            showToast('No hay profesionales disponibles en este momento', 'error');
        } else {
            // Multiple stylists, show selection
            renderStylists();
            goToStep('step-stylist');
        }
    };

    function renderStylists() {
        const stylists = getStylists().filter(s => s.active);
        const container = $('stylists-list');
        if (stylists.length === 0) {
            container.innerHTML = '<div class="empty-state"><div class="empty-state-icon"><svg viewBox="0 0 24 24" width="48" height="48" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg></div><p>No hay profesionales disponibles</p></div>';
            return;
        }
        container.innerHTML = stylists.map(s => {
            const initials = s.initials || sanitize(s.name).split(' ').map(part => part.charAt(0)).slice(0, 2).join('').toUpperCase();
            return `
            <div class="card card-stylist" data-id="${s.id}" onclick="selectStylist(${s.id})">
                <div class="card-content">
                    <span class="stylist-avatar">${sanitize(initials)}</span>
                    <div class="card-name">${sanitize(s.name)}</div>
                    ${s.role ? `<div class="stylist-role">${sanitize(s.role)}</div>` : ''}
                    <div class="card-detail">Disponible</div>
                </div>
            </div>
        `;
        }).join('');
    }

    window.selectStylist = function (id) {
        bookingState.stylistId = id;
        document.querySelectorAll('#stylists-list .card').forEach(c => {
            c.classList.toggle('selected', Number(c.dataset.id) === id);
        });
        
        // Update title with stylist name
        const stylist = getStylists().find(s => s.id === id);
        if (stylist) {
            updateDateTimeTitle(stylist.name);
        }
        
        renderTimeSlots();
        goToStep('step-datetime');
    };

    function onDateChange() {
        renderTimeSlots();
    }

    function updateDateTimeTitle(stylistName) {
        const title = $('datetime-title');
        if (title) {
            // If only one stylist, don't show the name
            const stylists = getStylists();
            if (stylists.length === 1) {
                title.textContent = 'Elegí fecha y hora';
            } else {
                title.textContent = `Elegí fecha y hora con ${sanitize(stylistName)}`;
            }
        }
    }

    function renderTimeSlots() {
        const dateStr = $('booking-date').value;
        if (!dateStr) return;

        const settings = getSettings();
        const selectedDate = new Date(dateStr + 'T00:00:00');
        const dayOfWeek = selectedDate.getDay();

        const container = $('time-slots-container');

        // Check if it's a working day and get that day's configured hours
        const dayHours = settings.workingDays.includes(dayOfWeek) ? getDayHours(settings, dayOfWeek) : null;
        if (!dayHours) {
            container.innerHTML = '<p class="text-center mt-2" style="color:var(--text-muted)">Este día no hay atención. Elegí otro día.</p>';
            return;
        }
        
        // Check if day is fully blocked
        const blocks = getBlocks().filter(b => b.stylistId === bookingState.stylistId && b.date === dateStr);
        const fullDayBlock = blocks.find(b => b.fullDay);
        
        if (fullDayBlock) {
            container.innerHTML = '<p class="text-center mt-2" style="color:var(--text-muted)">Este día no hay atención. Elegí otro día.</p>';
            return;
        }
        
        // Get blocked times for this date
        const partialBlock = blocks.find(b => !b.fullDay);
        const blockedTimes = partialBlock ? new Set(partialBlock.blockedTimes || []) : new Set();

        // Generate time slots for the configured hours of this weekday
        const [openH, openM] = dayHours.open.split(':').map(Number);
        const [closeH, closeM] = dayHours.close.split(':').map(Number);
        const interval = settings.intervalMinutes;

        const openMinutes = openH * 60 + openM;
        const closeMinutes = closeH * 60 + closeM;

        // Get existing appointments for this date and stylist
        const appointments = getAppointments().filter(a =>
            a.date === dateStr &&
            a.stylistId === bookingState.stylistId &&
            a.status !== 'cancelled'
        );
        const bookedTimes = new Set(appointments.map(a => a.time));

        let slots = [];
        for (let m = openMinutes; m < closeMinutes; m += interval) {
            const hh = String(Math.floor(m / 60)).padStart(2, '0');
            const mm = String(m % 60).padStart(2, '0');
            const timeStr = hh + ':' + mm;

            const isTooSoon = !canBookAppointment(dateStr, timeStr, settings);
            const isBooked = bookedTimes.has(timeStr);
            const isBlocked = blockedTimes.has(timeStr);
            const isAvailable = !isTooSoon && !isBooked && !isBlocked;

            slots.push({ time: timeStr, available: isAvailable });
        }

        if (slots.length === 0) {
            container.innerHTML = '<p class="text-center mt-2" style="color:var(--text-muted)">No hay horarios disponibles.</p>';
            return;
        }

        container.innerHTML = slots.map(s => `
            <div class="time-slot ${s.available ? '' : 'unavailable'}" 
                 onclick="${s.available ? "selectTime('" + s.time + "')" : ''}">${s.time}</div>
        `).join('');
    }

    window.selectTime = function (time) {
        bookingState.time = time;
        bookingState.date = $('booking-date').value;

        document.querySelectorAll('.time-slot').forEach(s => {
            s.classList.toggle('selected', s.textContent.trim() === time && !s.classList.contains('unavailable'));
        });

        // Show client form
        renderBookingSummary();
        goToStep('step-client');
    };

    function renderBookingSummary() {
        const service = getServices().find(s => s.id === bookingState.serviceId);
        const stylist = getStylists().find(s => s.id === bookingState.stylistId);
        const summary = $('booking-summary');
        summary.innerHTML = `
            <p><strong>Servicio:</strong> ${sanitize(service?.name || '—')}</p>
            <p><strong>Profesional:</strong> ${sanitize(stylist?.name || '—')}</p>
            <p><strong>Fecha:</strong> ${formatDate(bookingState.date)}</p>
            <p><strong>Hora:</strong> ${bookingState.time} hs</p>
            <p><strong>Precio:</strong> ${formatPrice(service?.price || 0)}</p>
        `;
    }

    let isConfirming = false; // Prevenir doble clic

    window.confirmBooking = async function () {
        if (isConfirming) return; // Prevenir múltiples clics
        isConfirming = true;
        
        const name = $('client-name').value.trim();
        const email = $('client-email').value.trim();
        const phone = $('client-phone').value.trim();

        if (!name) { isConfirming = false; showToast('Ingresá tu nombre', 'error'); return; }
        if (!email) { isConfirming = false; showToast('Ingresá tu email', 'error'); return; }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            isConfirming = false;
            showToast('Email inválido', 'error');
            return;
        }
        if (!phone) { isConfirming = false; showToast('Ingresá tu teléfono', 'error'); return; }

        // Double-check slot is still available
        const settings = getSettings();
        if (!canBookAppointment(bookingState.date, bookingState.time, settings)) {
            isConfirming = false;
            showToast(getBookingNoticeMessage(settings), 'error');
            goToStep('step-datetime');
            renderTimeSlots();
            return;
        }

        const appointments = getAppointments();
        const conflict = appointments.find(a =>
            a.date === bookingState.date &&
            a.time === bookingState.time &&
            a.stylistId === bookingState.stylistId &&
            a.status !== 'cancelled'
        );
        if (conflict) {
            isConfirming = false;
            showToast('Ese horario ya fue reservado. Elegí otro.', 'error');
            goToStep('step-datetime');
            renderTimeSlots();
            return;
        }

        const service = getServices().find(s => s.id === bookingState.serviceId);
        const stylist = getStylists().find(s => s.id === bookingState.stylistId);

        const appointment = {
            id: generateId(),
            clientName: name,
            clientEmail: email,
            clientPhone: normalizePhone(phone),  // Normalizar teléfono para búsquedas consistentes
            serviceId: bookingState.serviceId,
            serviceName: service?.name || '—',
            stylistId: bookingState.stylistId,
            stylistName: stylist?.name || '—',
            date: bookingState.date,
            time: bookingState.time,
            price: service?.price || 0,
            duration: service?.duration || 30,
            status: 'confirmed',
            createdAt: new Date().toISOString(),
            clientNowMs: Date.now()  // Send client's current timestamp for server-side validation
        };

        // En la demo la reserva se guarda SOLO en el navegador: no se escribe en
        // Firestore, no se llama al backend y no se crea ningún evento real.
        // En modo conectado, el backend es la fuente de verdad y también sincroniza
        // con Google Calendar.
        let calendarCreated = false;
        let savedAppointment = null;

        if (DEMO) {
            const nextAppointments = getAppointments().filter(a => a.id !== appointment.id);
            nextAppointments.push(appointment);
            saveAppointments(nextAppointments);
            savedAppointment = appointment;
            console.info('[Demo] Reserva ficticia guardada localmente:', appointment.id);
        } else {
            try {
                const response = await apiFetch('/appointments', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(appointment)
                });

                if (!response.ok) {
                    const errorData = await response.json().catch(() => ({}));
                    const errorMsg = errorData.error || `Error ${response.status}: ${response.statusText}`;
                    throw new Error(errorMsg);
                }

                const result = await response.json();
                console.log('Turno sincronizado con backend:', result);

                calendarCreated = result.calendarCreated || false;
                if (calendarCreated) {
                    console.log('📅 [Calendar] Evento creado en Google Calendar:', result.appointment && result.appointment.calendarEventId);
                } else {
                    console.warn(`📅 [Calendar] El turno se guardó pero NO se creó el evento. Motivo: ${result.calendarReason || 'desconocido'}` +
                        (result.calendarError ? ` — ${result.calendarError}` : '') +
                        '\n   not_authorized = calendario sin conectar | refresh_failed = permiso vencido o revocado (reconectar) | calendar_error = Google rechazó la operación (ver logs del backend)');
                }
                savedAppointment = result.appointment || appointment;

                const nextAppointments = getAppointments().filter(a => a.id !== savedAppointment.id);
                nextAppointments.push(savedAppointment);
                saveAppointments(nextAppointments);

                await syncAppointmentsFromFirestore();
            } catch (error) {
                console.error('Network error:', error);
                isConfirming = false;
                showToast('No se pudo confirmar el turno. Intentá nuevamente. ' + error.message, 'error');
                return;
            }
        }

        const finalAppointment = savedAppointment || appointment;

        // Show confirmation FIRST
        console.log('📝 Preparando detalles de confirmación...');
        
        let confirmationMessage = '';
        if (DEMO) {
            confirmationMessage = `
                <p style="margin-top:1rem;padding:1rem;background:rgba(139,92,246,0.12);border-radius:10px;font-size:0.85rem;line-height:1.6;">
                    Reserva de demostración guardada en este navegador. No se envió a ningún servidor ni a Google Calendar.
                </p>
            `;
        } else if (calendarCreated) {
            confirmationMessage = `
                <p style="margin-top:1rem;padding:1rem;background:rgba(139,92,246,0.12);border-radius:10px;font-size:0.85rem;">
                    Turno confirmado y sincronizado automáticamente al Google Calendar del profesional.
                </p>
            `;
        } else {
            confirmationMessage = `
                <p style="margin-top:1rem;padding:1rem;background:rgba(232,194,122,0.1);border-radius:10px;font-size:0.85rem;border-left:4px solid var(--warning);">
                    Turno confirmado. El profesional aún no ha conectado su Google Calendar, así que será notificado manualmente.
                </p>
            `;
        }
        
        $('confirmation-details').innerHTML = `
            <p><strong>Servicio:</strong> ${sanitize(finalAppointment.serviceName)}</p>
            <p><strong>Profesional:</strong> ${sanitize(finalAppointment.stylistName)}</p>
            <p><strong>Fecha:</strong> ${formatDate(finalAppointment.date)}</p>
            <p><strong>Hora:</strong> ${finalAppointment.time} hs</p>
            <p><strong>Precio:</strong> ${formatPrice(finalAppointment.price)}</p>
            <p><strong>Cliente:</strong> ${sanitize(finalAppointment.clientName)}</p>
            <p><strong>Email:</strong> ${sanitize(finalAppointment.clientEmail)}</p>
            <p><strong>Teléfono:</strong> ${sanitize(finalAppointment.clientPhone)}</p>
            ${confirmationMessage}
        `;

        console.log('Mostrando pantalla de confirmación');
        goToStep('step-confirmation');
        
        showToast('¡Turno reservado con éxito!', 'success');
        
        // Reset flag after showing confirmation
        isConfirming = false;
        console.log('Confirmación completada, flag reseteado');
        
        // En demo solo se ofrece el .ics: no hay envío real de emails.
        if (DEMO) {
            showCalendarDownloadOption(generateICS(finalAppointment, stylist, service), finalAppointment);
        } else {
            setTimeout(() => {
                console.log('📧 Enviando invitaciones en segundo plano...');
                sendCalendarInvitations(finalAppointment, stylist, service);
            }, 100);
        }
    };

    window.resetBooking = function () {
        console.log('🔄 RESET BOOKING llamado');
        bookingState = { serviceId: null, stylistId: null, date: null, time: null };
        $('client-name').value = '';
        $('client-email').value = '';
        $('client-phone').value = '';
        const today = new Date().toISOString().split('T')[0];
        $('booking-date').value = today;
        
        // Reset calendar to current month
        calendarDate = new Date();
        renderCalendar();
        
        // Reset datetime title
        const title = $('datetime-title');
        if (title) {
            title.textContent = 'Elegí fecha y hora';
        }
        
        renderServices();
        goToStep('step-service');
    };

    // ===== NAVIGATION HISTORY =====
    let navigationHistory = ['step-service']; // Track navigation for back button
    
    // Handle browser back button
    window.addEventListener('popstate', (event) => {
        console.log('📍 popstate event triggered, state:', event.state);
        
        if (event.state && event.state.stepId) {
            // Navigate back to the previous step
            const previousStep = event.state.stepId;
            navigationHistory = navigationHistory.filter(s => s !== previousStep);
            
            // Hide all steps and show the one from history
            document.querySelectorAll('#app-client .step').forEach(s => s.classList.add('hidden'));
            const stepElement = $(previousStep);
            if (stepElement) {
                stepElement.classList.remove('hidden');
                
                // Re-render if needed
                if (previousStep === 'step-datetime') {
                    renderCalendar();
                }
                updateBookingProgress(previousStep);
            }
            
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    });
    
    window.goToStep = function (stepId) {
        console.log('📍 goToStep llamado:', stepId);
        
        // Add to navigation history
        if (!navigationHistory.includes(stepId)) {
            navigationHistory.push(stepId);
        }
        
        // Update browser history. Se agrega una entrada por paso para que el botón "atrás"
        // del navegador funcione, pero la URL no cambia: siempre queda el dominio del sitio.
        window.history.pushState(
            { stepId: stepId },
            `Turnos - ${stepId}`,
            window.location.pathname
        );
        
        // Hide all steps and show the target step
        document.querySelectorAll('#app-client .step').forEach(s => s.classList.add('hidden'));
        $(stepId).classList.remove('hidden');
        
        // Scroll to top when changing steps
        window.scrollTo({ top: 0, behavior: 'smooth' });
        
        // Render calendar when going to datetime step
        if (stepId === 'step-datetime') {
            renderCalendar();
        }

        updateBookingProgress(stepId);
        
        console.log('📍 Nueva URL:', window.location.href);
    };

    // Smart back button from datetime step - skips stylist selection if only one stylist
    window.goBackFromDateTime = function () {
        // Try to go back in browser history first
        if (navigationHistory.length > 1) {
            window.history.back();
        } else {
            // Fallback if history is empty
            const activeStylists = getStylists().filter(s => s.active);
            
            if (activeStylists.length === 1) {
                // Only one stylist, go back to service selection
                const title = $('datetime-title');
                if (title) {
                    title.textContent = 'Elegí fecha y hora';
                }
                goToStep('step-service');
            } else {
                // Multiple stylists, go back to stylist selection
                renderStylists();
                goToStep('step-stylist');
            }
        }
    };
    
    // Generic back button handler
    window.goBack = function () {
        if (navigationHistory.length > 1) {
            window.history.back();
        } else {
            // Fallback - go to first step
            goToStep('step-service');
        }
    };

    // ---------- CHECK MY BOOKINGS ----------
    window.checkMyBookings = async function (options = {}) {
        const phone = $('check-phone').value.trim();
        if (!phone) { showToast('Ingresá tu teléfono', 'error'); return; }

        console.log(`🔍 [Turnos] Buscando turnos del teléfono ${maskPhone(phone)} (ingresado: "${phone.length} caracteres")`);

        // Sincronizar turnos desde Firestore antes de mostrar
        if (options.syncRemote !== false) {
            await syncAppointmentsFromFirestore();
        }

        const all = getAppointments();
        const samePhone = all.filter(a => phonesMatch(a.clientPhone, phone));
        const appointments = samePhone
            .filter(a => a.status !== 'cancelled')
            .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

        console.log(`🔍 [Turnos] Turnos en memoria: ${all.length} | con ese teléfono: ${samePhone.length} | sin cancelar: ${appointments.length}`);
        if (samePhone.length === 0 && all.length > 0) {
            console.log('🔍 [Turnos] Ningún turno coincide. Teléfonos guardados (enmascarados):',
                [...new Set(all.map(a => maskPhone(a.clientPhone)))].slice(0, 15));
        }

        const container = $('my-bookings-result');
        if (appointments.length === 0) {
            container.innerHTML = '<p class="mt-1" style="color:var(--text-muted)">No se encontraron turnos con ese teléfono. Probá con el mismo número que usaste al reservar (con código de área).</p>';
            return;
        }

        container.innerHTML = appointments.map(a => {
            const realStatus = getAppointmentStatus(a);
            const canCancel = realStatus === 'pending' || realStatus === 'confirmed';
            return `
            <div class="my-booking-card">
                <div class="info">
                    <span class="date-time">${formatDate(a.date)} a las ${a.time} hs</span>
                    <span>${sanitize(a.serviceName)} con ${sanitize(a.stylistName)}</span>
                </div>
                <div class="card-actions">
                    <span class="badge badge-${realStatus}">${statusLabel(realStatus)}</span>
                    ${canCancel ? `<button class="btn-cancel" onclick="cancelMyBooking('${a.id}')">Cancelar</button>` : ''}
                </div>
            </div>
        `;
        }).join('');
    };

    window.cancelMyBooking = async function (id) {
        const appointments = getAppointments();
        const apt = appointments.find(a => a.id === id);
        
        if (!apt) return;
        
        const settings = getSettings();
        if (!canCancelAppointment(apt.date, apt.time, settings)) {
            showToast(getCancellationNoticeMessage(settings), 'error');
            return;
        }

        // Show custom confirmation modal
        $('cancel-confirm-details').innerHTML = `
            <p><strong>Servicio:</strong> ${sanitize(apt.serviceName)}</p>
            <p><strong>Profesional:</strong> ${sanitize(apt.stylistName)}</p>
            <p><strong>Fecha:</strong> ${formatDate(apt.date)}</p>
            <p><strong>Hora:</strong> ${apt.time} hs</p>
        `;
        $('cancel-confirm-modal').classList.remove('hidden');

        // Wait for user confirmation
        const confirmed = await new Promise(resolve => {
            const btn = $('cancel-confirm-btn');
            const handler = () => { btn.removeEventListener('click', handler); closeModal('cancel-confirm-modal'); resolve(true); };
            btn.addEventListener('click', handler);
            // If modal is closed via Volver, resolve false
            const observer = new MutationObserver(() => {
                if ($('cancel-confirm-modal').classList.contains('hidden')) {
                    observer.disconnect();
                    resolve(false);
                }
            });
            observer.observe($('cancel-confirm-modal'), { attributes: true, attributeFilter: ['class'] });
        });

        if (!confirmed) return;
        
        try {
            if (DEMO) {
                // Cancelación local: no se llama al backend ni a Google Calendar.
                console.log(`[Demo] Cancelando turno ficticio ${apt.id} (${apt.date} ${apt.time})`);
                saveAppointments(appointments.filter(a => a.id !== apt.id));
            } else {
                // Call backend to delete appointment and calendar event
                console.log(`🗑️ [Turnos] Cancelando turno ${apt.id} (${apt.date} ${apt.time})...`);
                const response = await apiFetch(`/appointments/${apt.id}`, {
                    method: 'DELETE'
                });

                if (!response.ok) {
                    throw new Error('No se pudo cancelar el turno');
                }
                try {
                    const info = await response.clone().json();
                    console.log('🗑️ [Turnos] Turno cancelado. Evento de Calendar borrado:', info.calendarDeleted, info.calendarNote || '');
                } catch (e) { /* sin detalle */ }

                // Remove from local cache immediately so the list disappears without waiting for
                // Firestore propagation in the same request cycle.
                saveAppointments(appointments.filter(a => a.id !== apt.id));
            }

            // Show cancellation confirmation screen
            const container = $('my-bookings-result');
            container.innerHTML = `
                <div class="confirmation-box" style="margin-top: 1rem;">
                    <div class="confirmation-icon" style="background: rgba(240,138,138,0.1); border-color: rgba(240,138,138,0.4); color: var(--danger);">
                        <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.8">
                            <path d="M6 6l12 12M18 6 6 18"/>
                        </svg>
                    </div>
                    <h2>Turno Cancelado</h2>
                    <div style="text-align:left; margin: 1rem 0;">
                        <p><strong>Servicio:</strong> ${sanitize(apt.serviceName)}</p>
                        <p><strong>Profesional:</strong> ${sanitize(apt.stylistName)}</p>
                        <p><strong>Fecha:</strong> ${formatDate(apt.date)}</p>
                        <p><strong>Hora:</strong> ${apt.time} hs</p>
                    </div>
                    <p style="color: var(--text-muted); font-size: 0.9rem; margin-bottom: 1rem;">
                        Tu turno fue cancelado correctamente.
                    </p>
                    <button type="button" class="btn-primary" onclick="$('my-bookings-result').innerHTML=''; $('check-phone').value='';">Cerrar</button>
                </div>
            `;
        } catch (error) {
            showToast('Error al cancelar: ' + error.message, 'error');
            console.error('Error cancelling appointment:', error);
        }
    };

    function statusLabel(status) {
        const labels = { pending: 'Pendiente', confirmed: 'Confirmado', completed: 'Realizado', cancelled: 'Cancelado' };
        return labels[status] || status;
    }

    // Función para obtener el estado real del turno (considerando si ya pasó)
    function getAppointmentStatus(appointment) {
        // Si ya está cancelado, devolver ese estado
        if (appointment.status === 'cancelled') {
            return 'cancelled';
        }

        // Verificar si el turno ya pasó
        const appointmentDateTime = new Date(appointment.date + 'T' + appointment.time);
        const now = new Date();

        if (appointmentDateTime < now) {
            // Si ya pasó la hora, marcar como realizado
            return 'completed';
        }

        // Si no pasó, devolver el estado actual
        return appointment.status;
    }

    // Actualizar automáticamente los turnos que ya pasaron
    function updatePastAppointments() {
        const appointments = getAppointments();
        let changed = false;

        appointments.forEach(apt => {
            if (apt.status !== 'cancelled' && apt.status !== 'completed') {
                const realStatus = getAppointmentStatus(apt);
                if (realStatus === 'completed' && apt.status !== 'completed') {
                    apt.status = 'completed';
                    changed = true;
                }
            }
        });

        if (changed) {
            saveAppointments(appointments);
        }
    }

    // ============================================================
    //  ADMIN — LOGIN
    // ============================================================

    window.showAdminLogin = function () {
        $('admin-login-modal').classList.remove('hidden');
        $('admin-password').value = '';
        $('login-error').classList.add('hidden');
        setTimeout(() => $('admin-password').focus(), 100);
    };

    window.adminLogin = function () {
        const pwd = $('admin-password').value;
        const settings = getSettings();
        if (pwd === settings.adminPassword) {
            $('admin-login-modal').classList.add('hidden');
            $('app-client').classList.add('hidden');
            $('app-admin').classList.remove('hidden');
            initAdmin();
        } else {
            $('login-error').classList.remove('hidden');
        }
    };

    // Allow Enter key for login
    document.addEventListener('DOMContentLoaded', () => {
        $('admin-password').addEventListener('keydown', e => {
            if (e.key === 'Enter') window.adminLogin();
        });
    });

    // Contador de clicks para configuración técnica
    let logoutClickCount = 0;
    let logoutClickTimer = null;

    window.handleLogoutClick = function () {
        // Mostrar confirmación de logout
        const confirmed = confirm('¿Estás seguro de que querés cerrar sesión?');
        
        if (confirmed) {
            window.adminLogout();
        }
    };

    window.showTechnicalConfig = function () {
        const technicalSection = $('technical-section');
        const copy = technicalSection.innerHTML;
        $('technical-section-copy').innerHTML = copy;
        $('technical-config-modal').classList.remove('hidden');
    };

    window.adminLogout = function () {
        console.log('🔓 Closing admin session...');
        
        // Hide admin, show client
        $('app-admin').classList.add('hidden');
        $('app-client').classList.remove('hidden');
        
        // Reset booking state
        resetBooking();
        
        // Reinitialize client
        initClient();
        
        // Show success message
        showToast('Sesión cerrada correctamente', 'success');
        
        console.log('Admin logout completed');
    };

    window.closeModal = function (id) {
        $(id).classList.add('hidden');
    };

    // ============================================================
    //  ADMIN — PANEL
    // ============================================================

    function initAdmin() {
        updatePastAppointments();
        renderAdminAppointments();
        renderAdminServices();
        renderAdminStylists();
        loadSettingsForm();
        populateAvailabilityStylistDropdown();
    }
    
    function populateAvailabilityStylistDropdown() {
        const select = $('availability-stylist');
        const container = $('availability-stylist-container');
        const noStylistsMsg = $('no-stylists-message');
        const calendarWrapper = $('availability-calendar-wrapper');
        if (!select) return;
        
        const stylists = getStylists();
        
        // If no stylists, show message
        if (stylists.length === 0) {
            noStylistsMsg.classList.remove('hidden');
            container.classList.add('hidden');
            calendarWrapper.classList.add('hidden');
            return;
        }
        
        noStylistsMsg.classList.add('hidden');
        
        // If only one stylist, hide the dropdown and auto-select
        if (stylists.length === 1) {
            container.classList.add('hidden');
            select.value = stylists[0].id;
            selectedBlockStylist = stylists[0].id;
            calendarWrapper.classList.remove('hidden');
            renderAvailabilityCalendarDays();
            renderBlocksList();
        } else {
            container.classList.remove('hidden');
            calendarWrapper.classList.add('hidden');
            const options = [`<option value="">Seleccioná un profesional</option>`];
            stylists.forEach(s => {
                options.push(`<option value="${s.id}">${sanitize(s.name)}</option>`);
            });
            select.innerHTML = options.join('');
        }
    }

    // ---------- TABS ----------
    window.switchTab = function (btn) {
        document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
        btn.classList.add('active');
        document.querySelectorAll('.admin-tab-content').forEach(c => c.classList.add('hidden'));
        $(btn.dataset.tab).classList.remove('hidden');
    };

    // ---------- APPOINTMENTS ----------
    window.renderAdminAppointments = function () {
        let appointments = getAppointments();
        const filterDate = $('filter-date').value;
        
        // If there's a date filter, show all appointments for that date
        if (filterDate) {
            appointments = appointments.filter(a => a.date === filterDate);
            appointments.sort((a, b) => {
                const cmp = a.date.localeCompare(b.date);
                return cmp !== 0 ? cmp : a.time.localeCompare(b.time);
            });
        } else {
            // No filter: separate upcoming and past appointments
            const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
            
            const upcoming = appointments.filter(a => a.date >= today);
            const past = appointments.filter(a => a.date < today);
            
            // Sort upcoming by date/time ascending (nearest first)
            upcoming.sort((a, b) => {
                const cmp = a.date.localeCompare(b.date);
                return cmp !== 0 ? cmp : a.time.localeCompare(b.time);
            });
            
            // Sort past by date/time descending (most recent first), then limit to 6
            past.sort((a, b) => {
                const cmp = b.date.localeCompare(a.date);
                return cmp !== 0 ? cmp : b.time.localeCompare(a.time);
            });
            const recentPast = past.slice(0, 6);
            
            // Combine: upcoming first, then recent past
            appointments = [...upcoming, ...recentPast];
        }

        const tbody = $('appointments-tbody');
        if (appointments.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" class="text-center" style="padding:2rem;color:var(--text-muted)">No hay turnos para mostrar</td></tr>';
            return;
        }

        tbody.innerHTML = appointments.map(a => {
            const realStatus = getAppointmentStatus(a);
            return `
            <tr>
                <td>${formatDate(a.date)}</td>
                <td>${a.time}</td>
                <td>${sanitize(a.clientName)}</td>
                <td>${sanitize(a.clientPhone)}</td>
                <td>${sanitize(a.serviceName)}</td>
                <td>${sanitize(a.stylistName)}</td>
                <td><span class="badge badge-${realStatus}">${statusLabel(realStatus)}</span></td>
                <td class="actions">
                    ${realStatus === 'confirmed' ? `
                        <button class="btn-success" onclick="updateAppointmentStatus('${a.id}','completed')">Completar</button>
                        <button class="btn-danger" onclick="updateAppointmentStatus('${a.id}','cancelled')">Cancelar</button>
                    ` : ''}
                    ${realStatus === 'pending' ? `
                        <button class="btn-success" onclick="updateAppointmentStatus('${a.id}','confirmed')">Confirmar</button>
                        <button class="btn-danger" onclick="updateAppointmentStatus('${a.id}','cancelled')">Cancelar</button>
                    ` : ''}
                </td>
            </tr>
        `;
        }).join('');
    };

    // Cambia el estado de un turno desde el panel admin. Antes solo se guardaba en el
    // navegador y la sincronización en tiempo real con Firestore lo volvía a pisar, por
    // eso "Cancelar" parecía no hacer nada. Ahora pasa por el backend:
    //   - cancelled  → DELETE /appointments/:id (borra el turno y el evento de Google Calendar)
    //   - otros      → PATCH  /appointments/:id/status
    window.updateAppointmentStatus = async function (id, status) {
        const appointments = getAppointments();
        const apt = appointments.find(a => String(a.id) === String(id));
        console.log(`🛠️ [Admin] updateAppointmentStatus id=${id} → ${status}`, apt ? `(${apt.serviceName}, ${apt.date} ${apt.time})` : '(no está en el caché local)');

        if (!apt) {
            showToast('No se encontró el turno. Recargá el panel.', 'error');
            return;
        }

        if (status === 'cancelled') {
            const detail = `${apt.serviceName} - ${apt.clientName}\n${formatDate(apt.date)} ${apt.time} hs`;
            const extra = DEMO ? '\n\nEs una reserva ficticia de demostración.' : '\n\nSe borrará también del Google Calendar.';
            if (!confirm(`¿Cancelar este turno?\n\n${detail}${extra}`)) {
                console.log('🛠️ [Admin] Cancelación abortada por el usuario');
                return;
            }
        }

        // En la demo el cambio queda solo en localStorage.
        if (DEMO) {
            const current = getAppointments();
            if (status === 'cancelled') {
                saveAppointments(current.filter(a => String(a.id) !== String(apt.id)));
            } else {
                saveAppointments(current.map(a => String(a.id) === String(apt.id) ? { ...a, status } : a));
            }
            renderAdminAppointments();
            renderCalendar();
            showToast(status === 'cancelled' ? 'Turno cancelado (demo)' : 'Estado actualizado', 'success');
            return;
        }

        try {
            let response;
            if (status === 'cancelled') {
                response = await apiFetch(`/appointments/${encodeURIComponent(apt.id)}`, { method: 'DELETE' });
            } else {
                response = await apiFetch(`/appointments/${encodeURIComponent(apt.id)}/status`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ status })
                });
            }

            // 404 al cancelar = el turno ya no existe en el servidor: lo sacamos del panel igual
            const alreadyGone = status === 'cancelled' && response.status === 404;
            if (!response.ok && !alreadyGone) {
                const errBody = await response.json().catch(() => ({}));
                throw new Error(errBody.error || `Error ${response.status}`);
            }
            if (alreadyGone) {
                console.warn('🛠️ [Admin] El turno no existía en el servidor (404). Se quita del panel.');
            }

            let info = {};
            try { info = await response.clone().json(); } catch (e) { /* sin cuerpo */ }

            // Reflejar el cambio ya mismo en el caché local; Firestore lo confirmará enseguida
            const current = getAppointments();
            if (status === 'cancelled') {
                saveAppointments(current.filter(a => String(a.id) !== String(apt.id)));
            } else {
                saveAppointments(current.map(a => String(a.id) === String(apt.id) ? { ...a, status } : a));
            }
            renderAdminAppointments();
            renderCalendar();

            if (status === 'cancelled') {
                if (info.calendarDeleted) {
                    showToast('Turno cancelado y evento borrado de Google Calendar', 'success');
                } else if (info.calendarNote && /Error|no conectado/i.test(info.calendarNote)) {
                    console.warn('🛠️ [Admin] Turno cancelado, pero Calendar dijo:', info.calendarNote);
                    showToast('Turno cancelado. Ojo: ' + info.calendarNote, 'info');
                } else {
                    showToast('Turno cancelado', 'success');
                }
            } else {
                showToast('Estado actualizado', 'success');
            }
            console.log(`🛠️ [Admin] ✔ Turno ${apt.id} → ${status}`, info);
        } catch (error) {
            console.error(`🛠️ [Admin] ✖ No se pudo cambiar el estado del turno ${id} a ${status}:`, error.message);
            showToast('No se pudo actualizar el turno: ' + error.message, 'error');
        }
    };

    window.clearFilterDate = function () {
        $('filter-date').value = '';
        renderAdminAppointments();
    };

    // ---------- SERVICES CRUD ----------
    function renderAdminServices() {
        const services = getServices();
        const tbody = $('services-tbody');
        if (services.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center" style="padding:2rem;color:var(--text-muted)">No hay servicios</td></tr>';
            return;
        }
        tbody.innerHTML = services.map(s => `
            <tr>
                <td>
                    ${s.image ? `<img src="${s.image}" style="width:40px;height:40px;object-fit:cover;border-radius:4px;vertical-align:middle;margin-right:0.5rem;">` : ''}
                    ${sanitize(s.name)}
                </td>
                <td>${s.duration} min</td>
                <td>${formatPrice(s.price)}</td>
                <td>${s.image ? 'Imagen' : '—'}</td>
                <td class="actions">
                    <button class="btn-warning" onclick="editService(${s.id})">Editar</button>
                    <button class="btn-danger" onclick="deleteService(${s.id})">Eliminar</button>
                </td>
            </tr>
        `).join('');
    }

    window.showServiceForm = function (service) {
        const isEdit = !!service;
        $('form-modal-title').textContent = isEdit ? 'Editar Servicio' : 'Nuevo Servicio';
        $('form-modal-body').innerHTML = `
            <div class="form-group">
                <label>Nombre del servicio</label>
                <input type="text" id="svc-name" class="input-field" value="${isEdit ? sanitize(service.name) : ''}" maxlength="100">
            </div>
            <div class="form-group">
                <label>Duración (minutos)</label>
                <input type="number" id="svc-duration" class="input-field" min="5" max="480" value="${isEdit ? service.duration : 30}">
            </div>
            <div class="form-group">
                <label>Precio ($)</label>
                <input type="number" id="svc-price" class="input-field" min="0" value="${isEdit ? service.price : ''}">
            </div>
            <div class="form-group">
                <label>Imagen del servicio (opcional)</label>
                <input type="file" id="svc-image" class="input-field" accept="image/*" onchange="previewServiceImage(event)">
                <small style="display:block;margin-top:0.5rem;color:var(--text-muted);">Formatos: JPG, PNG, GIF (máx. 500KB recomendado)</small>
                <div id="image-preview" style="margin-top:1rem;">
                    ${isEdit && service.image ? `
                        <img src="${service.image}" style="max-width:200px;max-height:200px;border-radius:8px;border:2px solid var(--border-color);">
                        <br>
                        <button type="button" class="btn-danger btn-sm" onclick="removeServiceImage()" style="margin-top:0.5rem;">✕ Eliminar imagen</button>
                    ` : ''}
                </div>
            </div>
            <button class="btn-primary" onclick="saveService(${isEdit ? service.id : 0})">Guardar</button>
        `;
        $('form-modal').classList.remove('hidden');
    };

    window.previewServiceImage = function (event) {
        const file = event.target.files[0];
        if (!file) return;
        
        // Validar tamaño (máx 1MB)
        if (file.size > 1024 * 1024) {
            showToast('La imagen es muy grande. Máximo 1MB.', 'error');
            event.target.value = '';
            return;
        }
        
        const reader = new FileReader();
        reader.onload = function(e) {
            const preview = $('image-preview');
            preview.innerHTML = `<img src="${e.target.result}" style="max-width:200px;max-height:200px;border-radius:8px;border:2px solid var(--border-color);">
                <br>
                <button type="button" class="btn-danger btn-sm" onclick="removeServiceImage()" style="margin-top:0.5rem;">✕ Eliminar imagen</button>`;
        };
        reader.readAsDataURL(file);
    };

    window.removeServiceImage = function () {
        const preview = $('image-preview');
        preview.innerHTML = '<p style="color:var(--text-muted);font-size:0.9rem;">Imagen eliminada</p>';
        $('svc-image').value = '';
        // Set a flag to remove image on save
        preview.dataset.removeImage = 'true';
    };

    window.saveService = function (id) {
        const name = $('svc-name').value.trim();
        const duration = parseInt($('svc-duration').value, 10);
        const price = parseInt($('svc-price').value, 10);
        const imageInput = $('svc-image');
        const preview = $('image-preview');

        if (!name) { showToast('Ingresá el nombre', 'error'); return; }
        if (!duration || duration < 5) { showToast('Duración inválida', 'error'); return; }
        if (isNaN(price) || price < 0) { showToast('Precio inválido', 'error'); return; }

        const services = getServices();
        
        // Check if image was explicitly removed
        if (preview.dataset.removeImage === 'true') {
            saveFinalService(id, name, duration, price, null);
            return;
        }
        
        // Procesar imagen si hay una nueva
        if (imageInput.files && imageInput.files[0]) {
            const file = imageInput.files[0];
            const reader = new FileReader();
            
            reader.onload = function(e) {
                const imageData = e.target.result;
                saveFinalService(id, name, duration, price, imageData);
            };
            
            reader.readAsDataURL(file);
        } else {
            // No hay imagen nueva, mantener la existente si es edición
            const existingImage = id !== 0 ? services.find(s => s.id === id)?.image : null;
            saveFinalService(id, name, duration, price, existingImage || null);
        }
    };

    function saveFinalService(id, name, duration, price, image) {
        const services = getServices();
        
        if (id === 0) {
            // New
            const newId = services.length > 0 ? Math.max(...services.map(s => s.id)) + 1 : 1;
            const newService = { id: newId, name, duration, price };
            if (image) {
                newService.image = image;
            }
            services.push(newService);
        } else {
            // Edit
            const svc = services.find(s => s.id === id);
            if (svc) { 
                svc.name = name; 
                svc.duration = duration; 
                svc.price = price;
                if (image) {
                    svc.image = image;
                } else {
                    // Remove image property if null
                    delete svc.image;
                }
            }
        }

        saveServices(services);
        renderAdminServices();
        renderServices(); // Update client view
        closeModal('form-modal');
        showToast('Servicio guardado', 'success');
    }

    window.editService = function (id) {
        const service = getServices().find(s => s.id === id);
        if (service) window.showServiceForm(service);
    };

    window.deleteService = function (id) {
        if (!confirm('¿Eliminar este servicio?')) return;
        const services = getServices().filter(s => s.id !== id);
        saveServices(services);
        renderAdminServices();
        showToast('Servicio eliminado', 'success');
    };

    // ---------- STYLISTS CRUD ----------
    function renderAdminStylists() {
        const stylists = getStylists();
        const tbody = $('stylists-tbody');
        if (stylists.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center" style="padding:2rem;color:var(--text-muted)">No hay profesionales</td></tr>';
            return;
        }
        
        tbody.innerHTML = stylists.map(s => `
            <tr>
                <td>${sanitize(s.name)}</td>
                <td>${s.email ? sanitize(s.email) : '<span style="color:var(--text-muted);font-style:italic">Sin email</span>'}</td>
                <td><span class="badge ${s.active ? 'badge-confirmed' : 'badge-cancelled'}">${s.active ? 'Activo' : 'Inactivo'}</span></td>
                <td>
                    <span id="calendar-status-${s.id}" class="badge badge-pending">
                        Verificando...
                    </span>
                </td>
                <td class="actions">
                    <div class="actions-grid">
                        <button class="btn-action btn-warning" onclick="editStylist(${s.id})">Editar</button>
                        <button class="btn-action btn-secondary" onclick="toggleStylist(${s.id})">${s.active ? 'Desactivar' : 'Activar'}</button>
                        <div id="calendar-btn-${s.id}">
                            <button class="btn-action btn-success" onclick="connectStylistCalendar(${s.id})">📅 Conectar Calendario</button>
                        </div>
                        <button class="btn-action btn-danger" onclick="deleteStylist(${s.id})">Eliminar</button>
                    </div>
                </td>
            </tr>
        `).join('');
        
        // Fetch and update calendar status asynchronously (updates both badge and button)
        updateCalendarStatus();
    }

    window.showStylistForm = function (stylist) {
        const isEdit = !!stylist;
        $('form-modal-title').textContent = isEdit ? 'Editar Profesional' : 'Nuevo Profesional';
        $('form-modal-body').innerHTML = `
            <div class="form-group">
                <label>Nombre</label>
                <input type="text" id="sty-name" class="input-field" value="${isEdit ? sanitize(stylist.name) : ''}" maxlength="100">
            </div>
            <div class="form-group">
                <label>Email (para recibir notificaciones de turnos)</label>
                <input type="email" id="sty-email" class="input-field" value="${isEdit && stylist.email ? sanitize(stylist.email) : ''}" placeholder="profesional@email.com" maxlength="100">
            </div>
            <button class="btn-primary" onclick="saveStylist(${isEdit ? stylist.id : 0})">Guardar</button>
        `;
        $('form-modal').classList.remove('hidden');
    };

    window.saveStylist = function (id) {
        const name = $('sty-name').value.trim();
        const email = $('sty-email').value.trim();
        if (!name) { showToast('Ingresá el nombre', 'error'); return; }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            showToast('Email inválido', 'error');
            return;
        }

        const stylists = getStylists();
        if (id === 0) {
            const newId = stylists.length > 0 ? Math.max(...stylists.map(s => s.id)) + 1 : 1;
            stylists.push({ id: newId, name, email: email || '', active: true });
        } else {
            const sty = stylists.find(s => s.id === id);
            if (sty) {
                sty.name = name;
                sty.email = email || '';
            }
        }

        saveStylists(stylists);
        renderAdminStylists();
        closeModal('form-modal');
        showToast('Profesional guardado', 'success');
    };

    window.editStylist = function (id) {
        const stylist = getStylists().find(s => s.id === id);
        if (stylist) window.showStylistForm(stylist);
    };

    window.toggleStylist = function (id) {
        const stylists = getStylists();
        const sty = stylists.find(s => s.id === id);
        if (sty) {
            sty.active = !sty.active;
            saveStylists(stylists);
            renderAdminStylists();
            showToast(sty.active ? 'Profesional activado' : 'Profesional desactivado', 'success');
        }
    };

    window.deleteStylist = function (id) {
        if (!confirm('¿Eliminar este profesional?')) return;
        const stylists = getStylists().filter(s => s.id !== id);
        saveStylists(stylists);
        renderAdminStylists();
        showToast('Profesional eliminado', 'success');
    };

    // ---------- GOOGLE CALENDAR CONNECTION ----------
    // Al volver de Google, el backend redirige a /?calendar_auth=success|error.
    // Si esto ocurre dentro de la ventana emergente, se cierra sola.
    document.addEventListener('DOMContentLoaded', () => {
        const params = new URLSearchParams(window.location.search);
        const result = params.get('calendar_auth');
        if (!result) return;
        console.log(`📅 [Calendar] Volvió de Google: calendar_auth=${result}`, params.get('message') || '');
        history.replaceState({}, '', window.location.pathname);
        if (result === 'success') {
            showToast('Google Calendar conectado. Podés cerrar esta ventana.', 'success');
            setTimeout(() => { try { window.close(); } catch (e) { /* no era una ventana emergente */ } }, 800);
        } else {
            showToast('No se pudo conectar el calendario: ' + (params.get('message') || 'error desconocido'), 'error');
        }
    });

    window.connectStylistCalendar = async function (stylistId) {
        if (DEMO) {
            showToast('Google Calendar está desactivado en la demostración.', 'info');
            return;
        }
        try {
            console.log(`📅 [Calendar] Iniciando conexión para el profesional ${stylistId}...`);
            const response = await apiFetch(`/auth/google/${stylistId}`);
            
            if (!response.ok) {
                throw new Error('No se pudo obtener la URL de autorización');
            }
            
            const data = await response.json();
            try {
                const u = new URL(data.authUrl);
                console.log('📅 [Calendar] URL de Google lista:', {
                    client_id: u.searchParams.get('client_id'),
                    redirect_uri: u.searchParams.get('redirect_uri'),
                    scope: u.searchParams.get('scope')
                });
            } catch (e) { /* URL no estándar */ }
            
            // Open OAuth window
            const width = 600;
            const height = 700;
            const left = (screen.width - width) / 2;
            const top = (screen.height - height) / 2;
            
            const authWindow = window.open(
                data.authUrl,
                'Google Calendar Authorization',
                `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
            );

            if (!authWindow) {
                throw new Error('El navegador bloqueó la ventana de autorización. Permití popups e intentá nuevamente.');
            }
            
            // Esperar la autorización consultando al backend. No se usa authWindow.closed:
            // la página de Google bloquea ese acceso (Cross-Origin-Opener-Policy) y devuelve
            // "cerrada" enseguida, así que el estado se verificaba antes de terminar de autorizar.
            let attempts = 0;
            const checkInterval = setInterval(async () => {
                attempts++;
                try {
                    const res = await apiFetch(`/auth/status/${stylistId}`, {}, { quiet: true });
                    if (res.ok) {
                        const status = await res.json();
                        if (attempts % 5 === 1) {
                            console.log(`📅 [Calendar] Esperando autorización... (intento ${attempts}, authorized=${status.authorized})`);
                        }
                        if (status.authorized) {
                            console.log('📅 [Calendar] ✔ Autorización detectada');
                            clearInterval(checkInterval);
                            await updateCalendarStatus();
                            showToast('Google Calendar conectado', 'success');
                            return;
                        }
                    }
                } catch (e) {
                    // reintenta en el próximo ciclo
                }
                if (attempts >= 90) { // ~3 minutos
                    console.warn('📅 [Calendar] Se agotó la espera sin detectar la autorización. Probá debugBackend(true) en la consola.');
                    clearInterval(checkInterval);
                    showToast('No se detectó la conexión. Si ya autorizaste, recargá el panel.', 'info');
                }
            }, 2000);
            
        } catch (error) {
            showToast('Error al conectar calendario: ' + error.message, 'error');
            console.error('Calendar connection error:', error);
        }
    };

    window.disconnectStylistCalendar = async function (stylistId) {
        if (DEMO) {
            showToast('Google Calendar está desactivado en la demostración.', 'info');
            return;
        }
        if (!confirm('¿Desconectar el Google Calendar de este profesional?\n\nLos turnos nuevos no se agregarán automáticamente.')) {
            return;
        }
        
        try {
            console.log(`📅 [Calendar] Desconectando calendario (profesional ${stylistId})...`);
            const response = await apiFetch(`/auth/disconnect/${stylistId}`, {
                method: 'DELETE'
            });
            
            if (!response.ok) {
                throw new Error('No se pudo desconectar el calendario');
            }
            
            await updateCalendarStatus();
            showToast('Calendario desconectado', 'success');
            
        } catch (error) {
            showToast('Error al desconectar: ' + error.message, 'error');
            console.error('Calendar disconnection error:', error);
        }
    };

    async function updateCalendarStatus() {
        const stylists = getStylists();

        if (DEMO) {
            stylists.forEach(stylist => {
                const statusEl = document.getElementById(`calendar-status-${stylist.id}`);
                if (statusEl) {
                    statusEl.className = 'badge badge-pending';
                    statusEl.textContent = 'Desactivado en demo';
                }
                const btnEl = document.getElementById(`calendar-btn-${stylist.id}`);
                if (btnEl) {
                    btnEl.innerHTML = '<span class="badge">Solo entorno real</span>';
                }
            });
            return;
        }
        
        for (const stylist of stylists) {
            try {
                const response = await apiFetch(`/auth/status/${stylist.id}`);
                if (response.ok) {
                    const data = await response.json();
                    console.log(`📅 [Calendar] Estado profesional ${stylist.id}: ${data.authorized ? 'CONECTADO' : 'sin conectar'}`);
                    const statusEl = document.getElementById(`calendar-status-${stylist.id}`);
                    if (statusEl) {
                        statusEl.className = `badge ${data.authorized ? 'badge-confirmed' : 'badge-pending'}`;
                        statusEl.textContent = data.authorized ? 'Google Calendar conectado' : 'Sin conectar';
                    }
                    const btnEl = document.getElementById(`calendar-btn-${stylist.id}`);
                    if (btnEl) {
                        btnEl.innerHTML = data.authorized
                            ? `<button class="btn-action btn-danger-alt" onclick="disconnectStylistCalendar(${stylist.id})">Desconectar</button>`
                            : `<button class="btn-action btn-success" onclick="connectStylistCalendar(${stylist.id})">Conectar calendario</button>`;
                    }
                }
            } catch (error) {
                console.warn(`Could not check calendar status for stylist ${stylist.id}:`, error);
                const statusEl = document.getElementById(`calendar-status-${stylist.id}`);
                if (statusEl) {
                    statusEl.className = 'badge badge-pending';
                    statusEl.textContent = 'Sin conectar';
                }
            }
        }
    }

    // ---------- SETTINGS ----------
    function loadSettingsForm() {
        const s = getSettings();
        const shopNameEl = $('setting-shop-name');
        const passwordEl = $('setting-password');
        const openTimeEl = $('setting-open-time');
        const closeTimeEl = $('setting-close-time');
        const intervalEl = $('setting-interval');
        const minBookingNoticeEl = $('setting-min-booking-notice');
        const minCancellationNoticeEl = $('setting-min-cancellation-notice');

        if (shopNameEl) shopNameEl.value = s.shopName;
        if (passwordEl) passwordEl.value = s.adminPassword;
        if (openTimeEl) openTimeEl.value = s.openTime;
        if (closeTimeEl) closeTimeEl.value = s.closeTime;
        if (intervalEl) intervalEl.value = s.intervalMinutes;
        if (minBookingNoticeEl) minBookingNoticeEl.value = getMinBookingNoticeHours(s);
        if (minCancellationNoticeEl) minCancellationNoticeEl.value = getMinCancellationNoticeHours(s);

        // Working days checkboxes
        const container = $('working-days-checks');
        if (container) {
            container.innerHTML = DAY_NAMES.map((name, i) => `
                <label class="day-check">
                    <input type="checkbox" value="${i}" ${s.workingDays.includes(i) ? 'checked' : ''}>
                    <span>${name}</span>
                </label>
            `).join('');
        }

        // Load EmailJS config
        const emailConfig = getEmailJSConfig();
        const emailServiceEl = $('emailjs-service-id');
        const emailTemplateEl = $('emailjs-template-id');
        const emailPublicEl = $('emailjs-public-key');
        
        if (emailServiceEl) emailServiceEl.value = emailConfig.serviceId || '';
        if (emailTemplateEl) emailTemplateEl.value = emailConfig.templateId || '';
        if (emailPublicEl) emailPublicEl.value = emailConfig.publicKey || '';
    }

    window.saveSettings = function () {
        const shopName = $('setting-shop-name').value.trim();
        const adminPassword = $('setting-password').value;
        const openTime = $('setting-open-time').value;
        const closeTime = $('setting-close-time').value;
        const intervalMinutes = parseInt($('setting-interval').value, 10);
        const minBookingNoticeHours = parseInt($('setting-min-booking-notice').value, 10);
        const minCancellationNoticeHours = parseInt($('setting-min-cancellation-notice').value, 10);

        if (!shopName) { showToast('Ingresá el nombre del local', 'error'); return; }
        if (!adminPassword) { showToast('Ingresá una contraseña', 'error'); return; }
        if (!openTime || !closeTime) { showToast('Ingresá horarios de apertura y cierre', 'error'); return; }
        if (openTime >= closeTime) { showToast('La hora de apertura debe ser antes del cierre', 'error'); return; }
        if (!intervalMinutes || intervalMinutes < 10) { showToast('Intervalo mínimo: 10 minutos', 'error'); return; }
        if (!Number.isInteger(minBookingNoticeHours) || minBookingNoticeHours < 0) {
            showToast('La anticipación mínima debe ser 0 o más horas', 'error');
            return;
        }
        if (!Number.isInteger(minCancellationNoticeHours) || minCancellationNoticeHours < 0) {
            showToast('La anticipación mínima para cancelar debe ser 0 o más horas', 'error');
            return;
        }

        const workingDays = [];
        document.querySelectorAll('#working-days-checks input:checked').forEach(cb => {
            workingDays.push(parseInt(cb.value, 10));
        });

        if (workingDays.length === 0) { showToast('Seleccioná al menos un día laboral', 'error'); return; }

        const settings = {
            shopName,
            adminPassword,
            openTime,
            closeTime,
            intervalMinutes,
            minBookingNoticeHours,
            minCancellationNoticeHours,
            workingDays
        };
        
        // Save to localStorage first (instant)
        saveSettingsData(settings);
        updateBookingNoticeUI(settings);
        
        // Save to Firestore (async, for cross-device sync)
        saveSettingsToFirestore(settings).then(() => {
            showToast('Configuración guardada y sincronizada', 'success');
        }).catch(err => {
            showToast('Configuración guardada localmente (sincronización pendiente)', 'warning');
            console.log('Firestore sync error:', err.message);
        });
    };

    async function saveSettingsToFirestore(settings) {
        if (DEMO || !window.db) return;
        
        try {
            const { doc, setDoc } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
            await setDoc(doc(window.db, 'settings', 'config'), settings);
            console.log('Settings saved to Firestore');
        } catch (error) {
            console.error('Error saving settings to Firestore:', error);
            throw error;
        }
    }

    // ---------- EMAIL INTEGRATION SETTINGS ----------
    window.saveEmailJSSettings = function () {
        const serviceId = $('emailjs-service-id').value.trim();
        const templateId = $('emailjs-template-id').value.trim();
        const publicKey = $('emailjs-public-key').value.trim();

        if (!serviceId || !templateId || !publicKey) {
            showToast('Completá todos los campos de EmailJS', 'error');
            return;
        }

        saveEmailJSConfig(serviceId, templateId, publicKey);
        showToast('Configuración de EmailJS guardada correctamente', 'success');
    };

    window.testEmailJSConnection = function () {
        const serviceId = $('emailjs-service-id').value.trim();
        const templateId = $('emailjs-template-id').value.trim();
        const publicKey = $('emailjs-public-key').value.trim();

        if (!serviceId || !templateId || !publicKey) {
            showToast('Primero guardá la configuración de EmailJS', 'error');
            return;
        }

        if (typeof emailjs === 'undefined') {
            showToast('EmailJS library no está cargada', 'error');
            return;
        }

        // Initialize EmailJS
        emailjs.init(publicKey);

        showToast('Probando conexión...', 'info');

        // Send test email
        const testParams = {
            to_email: 'test@test.com',
            client_name: 'Test Cliente',
            service_name: 'Test Servicio',
            stylist_name: 'Test Profesional',
            appointment_date: 'Test Fecha',
            appointment_time: 'Test Hora',
            shop_name: getSettings().shopName,
            ics_content: 'TEST',
            ics_filename: 'test.ics'
        };

        emailjs.send(serviceId, templateId, testParams, publicKey)
            .then(
                () => showToast('Conexión exitosa con EmailJS', 'success'),
                (error) => {
                    console.error('Error en test de EmailJS:', error);
                    showToast('Error: ' + (error.text || 'Verificá tus credenciales'), 'error');
                }
            );
    };

    // ---------- BACKEND INTEGRATION SETTINGS ----------
    // Backend URL está configurada en BACKEND_URL (línea ~10): '/api' (Cloud Functions)
    // No se necesita configurar desde el admin panel

    window.testBackendConnection = async function () {
        if (DEMO) {
            showToast('El backend no se utiliza en la demostración.', 'info');
            return;
        }
        const backendUrl = getBackendURL();
        
        showToast('Probando conexión...', 'info');
        
        const result = await checkBackendHealth(backendUrl);
        
        if (result.success) {
            showToast('Conexión exitosa con el servidor backend', 'success');
        } else {
            showToast('Error: ' + result.message, 'error');
        }
    };

    window.clearAllAppointments = function() {
        if (!confirm('ADVERTENCIA: Esta acción eliminará TODOS los turnos de la peluquería.\n\n¿Estás seguro de continuar?')) {
            return;
        }
        if (!confirm('Esta es la ÚLTIMA oportunidad para cancelar. Se perderán todos los datos de turnos. ¿Continuar?')) {
            return;
        }
        
        // Clear from localStorage
        saveAppointments([]);
        
        // Show success message
        showToast('Todos los turnos han sido eliminados', 'success');
        
        // Refresh admin view
        renderAdminAppointments();
    };

    // ============================================================
    //  CALENDAR INTEGRATION (.ics & EmailJS)
    // ============================================================

    /**
     * Genera un archivo .ics para eventos de calendario
     */
    function generateICS(appointment, stylist, service) {
        const settings = getSettings();
        const shopName = settings.shopName || 'Peluquería';
        
        // Parse date and time
        const [year, month, day] = appointment.date.split('-');
        const [hours, minutes] = appointment.time.split(':');
        const startDate = new Date(year, month - 1, day, hours, minutes);
        
        // Calculate end time based on service duration
        const duration = service?.duration || 30;
        const endDate = new Date(startDate.getTime() + duration * 60000);
        
        // Format dates for .ics (YYYYMMDDTHHMMSS)
        const formatICSDate = (date) => {
            const pad = (n) => String(n).padStart(2, '0');
            return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}00`;
        };
        
        const dtStart = formatICSDate(startDate);
        const dtEnd = formatICSDate(endDate);
        const dtStamp = formatICSDate(new Date());
        
        // Generate unique UID
        const uid = `appointment-${appointment.id}@${shopName.toLowerCase().replace(/\s/g, '')}.com`;
        
        // Build .ics content
        const icsContent = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            `PRODID:-//${BRAND.name || 'Atelier Violeta'}//Turnos//ES`,
            'CALSCALE:GREGORIAN',
            'METHOD:REQUEST',
            'BEGIN:VEVENT',
            `UID:${uid}`,
            `DTSTAMP:${dtStamp}`,
            `DTSTART:${dtStart}`,
            `DTEND:${dtEnd}`,
            `SUMMARY:${shopName} - ${appointment.serviceName}`,
            `DESCRIPTION:Cliente: ${appointment.clientName}\nTeléfono: ${appointment.clientPhone}\nServicio: ${appointment.serviceName}\nProfesional: ${appointment.stylistName}\nPrecio: ${formatPrice(appointment.price)}`,
            `LOCATION:${shopName}`,
            'STATUS:CONFIRMED',
            'SEQUENCE:0',
            `ORGANIZER;CN=${shopName}:mailto:noreply@${shopName.toLowerCase().replace(/\s/g, '')}.com`,
            'BEGIN:VALARM',
            'TRIGGER:-PT1H',
            'ACTION:DISPLAY',
            'DESCRIPTION:Recordatorio: Turno en 1 hora',
            'END:VALARM',
            'END:VEVENT',
            'END:VCALENDAR'
        ].join('\r\n');
        
        return icsContent;
    }

    /**
     * Envía invitaciones de calendario usando EmailJS
     * Requiere configuración previa en https://www.emailjs.com/
     */
    function sendCalendarInvitations(appointment, stylist, service) {
        const settings = getSettings();
        const icsContent = generateICS(appointment, stylist, service);
        
        // Check if EmailJS is configured
        const emailJSConfig = getData('emailjs_config', null);
        
        if (!emailJSConfig || !emailJSConfig.serviceId || !emailJSConfig.templateId || !emailJSConfig.publicKey) {
            console.warn('EmailJS no configurado. Las invitaciones de calendario no se enviarán automáticamente.');
            console.log('Configurar en: Panel Admin > Configuración > Integración Email');
            // Fallback: Show download links
            showCalendarDownloadOption(icsContent, appointment);
            return;
        }
        
        if (typeof emailjs === 'undefined') {
            console.error('EmailJS library no cargada. Agregá el script en el HTML.');
            showCalendarDownloadOption(icsContent, appointment);
            return;
        }
        
        // Encode .ics content to base64 for email attachment
        const icsBase64 = btoa(unescape(encodeURIComponent(icsContent)));
        
        // Prepare template parameters
        const emailParams = {
            to_email: appointment.clientEmail,
            client_name: appointment.clientName,
            service_name: appointment.serviceName,
            stylist_name: appointment.stylistName,
            appointment_date: formatDate(appointment.date),
            appointment_time: appointment.time,
            shop_name: settings.shopName,
            ics_content: icsContent,
            ics_filename: `turno-${appointment.id}.ics`
        };
        
        // Send to client
        emailjs.send(
            emailJSConfig.serviceId,
            emailJSConfig.templateId,
            emailParams,
            emailJSConfig.publicKey
        ).then(
            () => console.log('Email enviado al cliente:', appointment.clientEmail),
            (error) => {
                console.error('Error enviando email al cliente:', error);
                showCalendarDownloadOption(icsContent, appointment);
            }
        );
        
        // Send to stylist if email is configured
        if (stylist?.email) {
            const stylistParams = {
                ...emailParams,
                to_email: stylist.email,
                client_phone: appointment.clientPhone
            };
            
            emailjs.send(
                emailJSConfig.serviceId,
                emailJSConfig.templateId,
                stylistParams,
                emailJSConfig.publicKey
            ).then(
                () => console.log('Email enviado al profesional:', stylist.email),
                (error) => console.error('Error enviando email al profesional:', error)
            );
        }
    }

    /**
     * Muestra opción de descarga manual de .ics si EmailJS no está configurado
     */
    function showCalendarDownloadOption(icsContent, appointment) {
        const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        
        const downloadLink = document.createElement('a');
        downloadLink.href = url;
        downloadLink.download = `turno-${appointment.id}.ics`;
        downloadLink.textContent = 'Descargar evento de calendario (.ics)';
        downloadLink.className = 'btn-secondary';
        downloadLink.style.marginTop = '1rem';
        downloadLink.style.display = 'inline-block';
        
        const confirmDetails = $('confirmation-details');
        if (confirmDetails) {
            const downloadContainer = document.createElement('div');
            downloadContainer.style.marginTop = '1.5rem';
            downloadContainer.style.padding = '1rem';
            downloadContainer.style.background = 'rgba(212,160,36,0.1)';
            downloadContainer.style.borderRadius = '8px';
            downloadContainer.innerHTML = '<p style="margin:0 0 0.5rem 0;font-size:0.9rem;"><strong>📅 Agregar a tu calendario:</strong></p>';
            downloadContainer.appendChild(downloadLink);
            confirmDetails.appendChild(downloadContainer);
        }
    }

    // Helper functions for EmailJS config
    function saveEmailJSConfig(serviceId, templateId, publicKey) {
        setData('emailjs_config', { serviceId, templateId, publicKey });
    }

    function getEmailJSConfig() {
        return getData('emailjs_config', { serviceId: '', templateId: '', publicKey: '' });
    }

    // Helper functions for Backend Config
    function getBackendURL() {
        // Backend URL está definida en BACKEND_URL (línea ~10)
        return BACKEND_URL;
    }

    function saveGoogleOAuthConfig(clientId, redirectUri) {
        setData('google_oauth_config', { clientId, redirectUri });
    }

    function getGoogleOAuthConfig() {
        return getData('google_oauth_config', { clientId: '', redirectUri: '' });
    }

    async function checkBackendHealth(url) {
        if (DEMO) {
            return { success: true, message: 'Modo demostración: sin backend externo' };
        }
        try {
            const response = await apiFetch('/health', { 
                method: 'GET',
                headers: { 'Content-Type': 'application/json' }
            });
            if (response.ok) {
                const data = await response.json();
                return { success: true, message: data.message || 'Conectado' };
            }
            return { success: false, message: 'Servidor backend no responde correctamente' };
        } catch (error) {
            return { success: false, message: 'No se puede conectar al servidor backend: ' + error.message };
        }
    }

    // ============================================================
    //  AVAILABILITY / BLOCKS MANAGEMENT
    // ============================================================

    let availabilityCalendarDate = new Date();
    let selectedBlockDate = null;
    let selectedBlockStylist = null;

    window.renderAvailabilityCalendar = function() {
        const stylistId = $('availability-stylist').value;
        if (!stylistId) {
            $('availability-calendar-wrapper').classList.add('hidden');
            return;
        }
        
        $('availability-calendar-wrapper').classList.remove('hidden');
        selectedBlockStylist = stylistId;
        renderAvailabilityCalendarDays();
        renderBlocksList();
    };

    function renderAvailabilityCalendarDays() {
        const year = availabilityCalendarDate.getFullYear();
        const month = availabilityCalendarDate.getMonth();
        const settings = getSettings();
        
        // Update header
        const monthNames = [
            'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
            'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
        ];
        $('availability-month-year').textContent = `${monthNames[month]} ${year}`;
        
        // Get first and last day of month
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);
        const daysInMonth = lastDay.getDate();
        const startingDayOfWeek = firstDay.getDay();
        
        // Get today for comparison
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        // Get blocks for selected stylist
        const blocks = getBlocks().filter(b => b.stylistId === selectedBlockStylist);
        const blockedDates = new Set(blocks.filter(b => b.fullDay).map(b => b.date));
        const partialBlockedDates = new Set(blocks.filter(b => !b.fullDay).map(b => b.date));
        
        // Generate calendar days
        const calendarDays = $('availability-calendar-days');
        calendarDays.innerHTML = '';
        
        // Add empty cells for days before month starts
        for (let i = 0; i < startingDayOfWeek; i++) {
            const emptyDay = document.createElement('div');
            emptyDay.className = 'calendar-day empty';
            calendarDays.appendChild(emptyDay);
        }
        
        // Add days of the month
        for (let day = 1; day <= daysInMonth; day++) {
            const dayDate = new Date(year, month, day);
            dayDate.setHours(0, 0, 0, 0);
            const dayOfWeek = dayDate.getDay();
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            
            const dayElement = document.createElement('div');
            dayElement.className = 'calendar-day';
            dayElement.textContent = day;
            
            // Check if day is in the past
            if (dayDate < today) {
                dayElement.classList.add('disabled');
            }
            // Check if it's not a working day
            else if (!settings.workingDays.includes(dayOfWeek)) {
                dayElement.classList.add('disabled');
            }
            // Check if it's blocked (full day)
            else if (blockedDates.has(dateStr)) {
                dayElement.classList.add('blocked-day');
                dayElement.title = 'Día bloqueado';
            }
            // Check if has partial blocks
            else if (partialBlockedDates.has(dateStr)) {
                dayElement.classList.add('partial-blocked-day');
                dayElement.title = 'Tiene horarios bloqueados';
            }
            // Check if it's today
            else if (dayDate.getTime() === today.getTime()) {
                dayElement.classList.add('today');
            }
            
            // Add click handler if not disabled
            if (!dayElement.classList.contains('disabled')) {
                dayElement.onclick = () => showBlockTimesModal(dateStr);
            }
            
            calendarDays.appendChild(dayElement);
        }
    }

    window.changeAvailabilityMonth = function(offset) {
        availabilityCalendarDate.setMonth(availabilityCalendarDate.getMonth() + offset);
        renderAvailabilityCalendarDays();
    };

    window.showBlockTimesModal = function(dateStr) {
        selectedBlockDate = dateStr;
        const date = new Date(dateStr + 'T00:00:00');
        const dayNames = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
        const monthNames = [
            'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
            'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
        ];
        
        $('block-modal-date').textContent = `${dayNames[date.getDay()]} ${date.getDate()} de ${monthNames[date.getMonth()]} ${date.getFullYear()}`;
        
        // Check if day is already fully blocked
        const blocks = getBlocks();
        const dayBlock = blocks.find(b => 
            b.stylistId === selectedBlockStylist && 
            b.date === dateStr && 
            b.fullDay
        );
        
        if (dayBlock) {
            // Day is fully blocked - show option to unblock
            $('admin-time-slots').innerHTML = '<p style="text-align:center; color:var(--danger); font-weight:600;">Este día está completamente bloqueado</p>';
        } else {
            // Show time slots
            renderAdminTimeSlots(dateStr);
        }
        
        $('block-times-modal').classList.remove('hidden');
    };

    function renderAdminTimeSlots(dateStr) {
        const settings = getSettings();
        const container = $('admin-time-slots');
        const weekday = new Date(dateStr + 'T00:00:00').getDay();
        const dayHours = getDayHours(settings, weekday) || { open: settings.openTime, close: settings.closeTime };

        // Generate time slots for the configured hours of this weekday
        const [openH, openM] = dayHours.open.split(':').map(Number);
        const [closeH, closeM] = dayHours.close.split(':').map(Number);
        const interval = settings.intervalMinutes;
        
        const openMinutes = openH * 60 + openM;
        const closeMinutes = closeH * 60 + closeM;
        
        // Get existing blocks for this date and stylist
        const blocks = getBlocks();
        const dayBlocks = blocks.filter(b => 
            b.stylistId === selectedBlockStylist && 
            b.date === dateStr &&
            !b.fullDay
        );
        const blockedTimes = dayBlocks.length > 0 ? new Set(dayBlocks[0].blockedTimes || []) : new Set();
        
        // Get existing appointments
        const appointments = getAppointments().filter(a =>
            a.date === dateStr &&
            a.stylistId === selectedBlockStylist &&
            a.status !== 'cancelled'
        );
        const bookedTimes = new Set(appointments.map(a => a.time));
        
        let html = '';
        for (let m = openMinutes; m < closeMinutes; m += interval) {
            const h = Math.floor(m / 60);
            const min = m % 60;
            const timeStr = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
            
            const isBooked = bookedTimes.has(timeStr);
            const isBlocked = blockedTimes.has(timeStr);
            
            let classes = 'time-slot';
            let onclick = '';
            let text = timeStr;
            
            if (isBooked) {
                classes += ' unavailable';
                text += ' (Reservado)';
            } else {
                if (isBlocked) {
                    classes += ' selected';
                }
                onclick = `onclick="toggleTimeBlock('${timeStr}')"`;
            }
            
            html += `<div class="${classes}" ${onclick} data-time="${timeStr}">${text}</div>`;
        }
        
        container.innerHTML = html;
    }

    window.toggleTimeBlock = function(timeStr) {
        const slot = document.querySelector(`#admin-time-slots .time-slot[data-time="${timeStr}"]`);
        if (slot && !slot.classList.contains('unavailable')) {
            slot.classList.toggle('selected');
        }
    };

    window.blockFullDay = function() {
        if (!selectedBlockDate || !selectedBlockStylist) return;
        
        const stylist = getStylists().find(s => s.id === selectedBlockStylist);
        if (!confirm(`¿Bloquear completamente el día ${selectedBlockDate} para ${stylist.name}?`)) {
            return;
        }
        
        let blocks = getBlocks();
        
        // Remove any partial blocks for this date
        blocks = blocks.filter(b => !(b.stylistId === selectedBlockStylist && b.date === selectedBlockDate));
        
        // Add full day block
        blocks.push({
            id: Date.now(),
            stylistId: selectedBlockStylist,
            date: selectedBlockDate,
            fullDay: true,
            blockedTimes: []
        });
        
        saveBlocks(blocks);
        showToast('Día bloqueado completamente', 'success');
        closeModal('block-times-modal');
        renderAvailabilityCalendarDays();
        renderBlocksList();
    };

    window.saveTimeBlocks = function() {
        if (!selectedBlockDate || !selectedBlockStylist) return;
        
        const selectedSlots = Array.from(document.querySelectorAll('#admin-time-slots .time-slot.selected:not(.unavailable)'));
        const blockedTimes = selectedSlots.map(slot => slot.dataset.time);
        
        let blocks = getBlocks();
        
        // Remove existing block for this date
        blocks = blocks.filter(b => !(b.stylistId === selectedBlockStylist && b.date === selectedBlockDate));
        
        // Add new block only if there are blocked times
        if (blockedTimes.length > 0) {
            blocks.push({
                id: Date.now(),
                stylistId: selectedBlockStylist,
                date: selectedBlockDate,
                fullDay: false,
                blockedTimes: blockedTimes
            });
            showToast(`${blockedTimes.length} horario(s) bloqueado(s)`, 'success');
        } else {
            showToast('Bloqueo eliminado (no hay horarios seleccionados)', 'success');
        }
        
        saveBlocks(blocks);
        closeModal('block-times-modal');
        renderAvailabilityCalendarDays();
        renderBlocksList();
    };

    function renderBlocksList() {
        if (!selectedBlockStylist) return;
        
        const blocks = getBlocks()
            .filter(b => b.stylistId === selectedBlockStylist)
            .sort((a, b) => a.date.localeCompare(b.date));
        
        const container = $('blocks-list');
        
        if (blocks.length === 0) {
            container.innerHTML = '<p style="color:var(--text-muted); text-align:center;">No hay bloqueos configurados para este profesional</p>';
            return;
        }
        
        const html = blocks.map(block => {
            const displayText = block.fullDay 
                ? '🚫 Día completo bloqueado' 
                : `${block.blockedTimes.length} horario(s) bloqueado(s)`;
            
            return `
                <div class="block-item" style="background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 1rem; margin-bottom: 0.5rem; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <strong>${block.date}</strong> - ${displayText}
                        ${!block.fullDay && block.blockedTimes.length > 0 ? `<div style="font-size: 0.85rem; color: var(--text-muted); margin-top: 0.25rem;">${block.blockedTimes.join(', ')}</div>` : ''}
                    </div>
                    <button class="btn-secondary btn-sm" onclick="removeBlock(${block.id})" style="margin-left: 1rem;">Eliminar</button>
                </div>
            `;
        }).join('');
        
        container.innerHTML = html;
    }

    window.removeBlock = function(blockId) {
        if (!confirm('¿Eliminar este bloqueo?')) return;
        
        let blocks = getBlocks();
        blocks = blocks.filter(b => b.id !== blockId);
        saveBlocks(blocks);
        
        showToast('Bloqueo eliminado', 'success');
        renderAvailabilityCalendarDays();
        renderBlocksList();
    };

    // ============================================================
    //  INIT
    // ============================================================

    document.addEventListener('DOMContentLoaded', async () => {
        // Initialize EmailJS if configured
        const emailConfig = getEmailJSConfig();
        if (emailConfig.publicKey && typeof emailjs !== 'undefined') {
            emailjs.init(emailConfig.publicKey);
        }
        
        // Initialize client FIRST with localStorage data (instantaneous)
        initClient();
        if (DEMO) return;

        // Esperar la inicialización opcional de Firebase antes de sincronizar.
        if (window.firebaseReady) {
            await window.firebaseReady;
        }

        // Load data from Firestore in background (no await - don't block UI)
        // Si hay cambios, se re-renderiza automáticamente
        loadFromFirestore().catch(err => {
            console.log('Background sync error (non-blocking):', err.message);
        });

        setupRealtimeFirestoreSync();
    });

})();
