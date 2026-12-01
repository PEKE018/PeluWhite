// ============================================================
//  CONFIGURACIÓN WHITE LABEL — ATELIER VIOLETA (DEMO)
// ============================================================
// Este archivo es la ÚNICA fuente de verdad de la identidad del negocio:
// marca, colores, tipografías, contacto, horarios, servicios, profesionales
// y políticas. Para adaptar la demo a otro establecimiento alcanza con
// cambiar los valores de este objeto (ver readme.md → "Cambiar de identidad").
//
// IMPORTANTE: la demo funciona en modo aislado (demoMode: true). No lee ni
// escribe el Firestore del negocio real, no llama al backend de producción y
// no envía eventos a Google Calendar. Los datos se guardan solo en el
// localStorage de este navegador bajo un namespace propio.
// ============================================================

(function () {
    'use strict';

    const CONFIG = {
        schemaVersion: 1,

        // ---------- MODO DEMOSTRACIÓN ----------
        demoMode: true,
        // Prefijo de almacenamiento: aísla los datos ficticios de cualquier dato
        // que hubiera quedado de la versión anterior de la aplicación ("pelu_...").
        storageNamespace: 'atelier_violeta_demo',
        demo: {
            // Contraseña del panel administrativo de la demo (visible en el modal).
            adminPassword: 'demo2026',
            // Si todas las reservas demo quedaron en el pasado, se regeneran para que
            // el calendario y el panel sigan mostrando actividad.
            refreshDemoData: true,
            notice: 'Demostración white label · Datos ficticios'
        },

        // ---------- MARCA ----------
        brand: {
            name: 'Atelier Violeta',
            shortName: 'Atelier Violeta',
            monogram: 'AV',
            descriptor: 'Peluquería & Estudio de belleza',
            tagline: 'Tu cabello, en su mejor versión.',
            description: 'Un atelier de peluquería y belleza donde el detalle, la calma y el oficio se encuentran. Reservá tu turno en menos de un minuto.',
            author: 'Valentín Escudero',
            // Favicon generado como SVG embebido: no requiere archivos externos.
            faviconBackground: '#4B2E83',
            faviconForeground: '#F3EDE4'
        },

        // ---------- IDENTIDAD VISUAL ----------
        theme: {
            colors: {
                background: '#10100F',
                surface: '#1C1826',
                surfaceSoft: '#241E30',
                violetDeep: '#4B2E83',
                primary: '#8B5CF6',
                lavender: '#C4B5FD',
                text: '#F3EDE4',
                textSecondary: '#B8ADC9',
                border: 'rgba(196, 181, 253, 0.14)',
                success: '#7ED9A7',
                warning: '#E8C27A',
                danger: '#F08A8A'
            },
            fonts: {
                heading: "'Fraunces', Georgia, 'Times New Roman', serif",
                body: "'DM Sans', system-ui, -apple-system, 'Segoe UI', sans-serif"
            },
            radius: { card: '22px', control: '14px' }
        },

        // ---------- CONTACTO Y UBICACIÓN ----------
        contact: {
            phone: '+54 11 5555 0142',
            phoneHref: 'tel:+541155550142',
            whatsapp: '+54 11 5555 0142',
            whatsappUrl: 'https://wa.me/5491155550142',
            email: 'hola@atelier-violeta.demo',
            emailHref: 'mailto:hola@atelier-violeta.demo',
            instagram: '@ateliervioleta.demo',
            instagramUrl: 'https://instagram.com/',
            address: 'Av. Violeta 1420, Palermo',
            city: 'Buenos Aires, Argentina',
            // Mapa opcional: la demo no incrusta ubicaciones reales.
            mapEmbedUrl: '',
            mapNote: 'Dirección ficticia utilizada únicamente para la demostración.'
        },

        // ---------- HORARIOS DE ATENCIÓN ----------
        // days usa el mismo criterio que JavaScript: 0 = domingo … 6 = sábado.
        hours: [
            { days: [1, 2, 3, 4, 5], label: 'Lunes a viernes', open: '09:00', close: '19:00' },
            { days: [6], label: 'Sábados', open: '09:00', close: '14:00' },
            { days: [0], label: 'Domingos', open: null, close: null, closed: true }
        ],

        // ---------- POLÍTICAS DE RESERVA ----------
        policies: {
            minBookingNoticeHours: 2,
            minCancellationNoticeHours: 3,
            bookingText: 'Las reservas deben realizarse con al menos 2 horas de anticipación.',
            cancellationText: 'Las cancelaciones deben realizarse con al menos 3 horas de anticipación.',
            appointmentIntervalMinutes: 30
        },

        // ---------- SERVICIOS ----------
        // Los precios son ilustrativos y se pueden editar desde el panel admin.
        services: [
            {
                id: 1,
                name: 'Corte femenino',
                description: 'Diagnóstico, lavado, corte personalizado y terminación.',
                duration: 45,
                price: 12000,
                tag: 'Corte'
            },
            {
                id: 2,
                name: 'Corte masculino',
                description: 'Corte a tijera o máquina con acabado prolijo.',
                duration: 30,
                price: 9000,
                tag: 'Corte'
            },
            {
                id: 3,
                name: 'Brushing',
                description: 'Lavado y secado con cepillo para un acabado con movimiento.',
                duration: 45,
                price: 10000,
                tag: 'Styling'
            },
            {
                id: 4,
                name: 'Coloración',
                description: 'Color completo con formulación personalizada y cuidado.',
                duration: 120,
                price: 35000,
                tag: 'Color'
            },
            {
                id: 5,
                name: 'Balayage',
                description: 'Iluminación a mano alzada para un degradé natural.',
                duration: 180,
                price: 55000,
                tag: 'Color'
            },
            {
                id: 6,
                name: 'Tratamiento capilar',
                description: 'Hidratación profunda y reparación de la fibra capilar.',
                duration: 60,
                price: 18000,
                tag: 'Cuidado'
            }
        ],

        // ---------- PROFESIONALES ----------
        // Los emails quedan vacíos en la demo para no notificar a nadie real.
        stylists: [
            { id: 1, name: 'Martina López', role: 'Directora de atelier · Color', initials: 'ML', active: true, email: '' },
            { id: 2, name: 'Camila Fernández', role: 'Stylist · Cortes y brushing', initials: 'CF', active: true, email: '' },
            { id: 3, name: 'Sofía Ramírez', role: 'Colorista · Balayage', initials: 'SR', active: true, email: '' }
        ],

        // ---------- RESERVAS FICTICIAS DE DEMOSTRACIÓN ----------
        // dayOffset es relativo al día en que se abre la demo. app.js las convierte
        // en fechas reales, saltea domingos y ajusta la hora si el horario no existe.
        demoAppointments: [
            { dayOffset: -6, time: '10:00', serviceId: 1, stylistId: 1, clientName: 'Lucía Méndez', clientPhone: '11 5555 0101', clientEmail: 'lucia.mendez@example.com' },
            { dayOffset: -6, time: '15:30', serviceId: 4, stylistId: 3, clientName: 'Josefina Paz', clientPhone: '11 5555 0102', clientEmail: 'josefina.paz@example.com' },
            { dayOffset: -4, time: '11:00', serviceId: 2, stylistId: 2, clientName: 'Valentina Ríos', clientPhone: '11 5555 0103', clientEmail: 'valentina.rios@example.com' },
            { dayOffset: -3, time: '16:00', serviceId: 5, stylistId: 3, clientName: 'Agustina Sosa', clientPhone: '11 5555 0104', clientEmail: 'agustina.sosa@example.com' },
            { dayOffset: -2, time: '09:30', serviceId: 3, stylistId: 2, clientName: 'Martina Duarte', clientPhone: '11 5555 0105', clientEmail: 'martina.duarte@example.com' },
            { dayOffset: -1, time: '17:00', serviceId: 6, stylistId: 1, clientName: 'Florencia Gil', clientPhone: '11 5555 0106', clientEmail: 'florencia.gil@example.com' },
            { dayOffset: 0, time: '10:30', serviceId: 1, stylistId: 1, clientName: 'Rocío Aguirre', clientPhone: '11 5555 0107', clientEmail: 'rocio.aguirre@example.com' },
            { dayOffset: 0, time: '14:00', serviceId: 3, stylistId: 2, clientName: 'Delfina Costa', clientPhone: '11 5555 0108', clientEmail: 'delfina.costa@example.com' },
            { dayOffset: 1, time: '11:30', serviceId: 4, stylistId: 3, clientName: 'Malena Ortiz', clientPhone: '11 5555 0109', clientEmail: 'malena.ortiz@example.com' },
            { dayOffset: 1, time: '16:30', serviceId: 2, stylistId: 2, clientName: 'Julieta Ferrer', clientPhone: '11 5555 0110', clientEmail: 'julieta.ferrer@example.com' },
            { dayOffset: 2, time: '09:30', serviceId: 1, stylistId: 1, clientName: 'Milagros Vega', clientPhone: '11 5555 0111', clientEmail: 'milagros.vega@example.com' },
            { dayOffset: 3, time: '13:00', serviceId: 5, stylistId: 3, clientName: 'Carolina Blanco', clientPhone: '11 5555 0112', clientEmail: 'carolina.blanco@example.com' },
            { dayOffset: 4, time: '10:00', serviceId: 6, stylistId: 1, clientName: 'Renata Silva', clientPhone: '11 5555 0113', clientEmail: 'renata.silva@example.com' },
            { dayOffset: 5, time: '15:00', serviceId: 3, stylistId: 2, clientName: 'Pilar Navarro', clientPhone: '11 5555 0114', clientEmail: 'pilar.navarro@example.com' },
            { dayOffset: 7, time: '11:00', serviceId: 4, stylistId: 1, clientName: 'Emilia Castro', clientPhone: '11 5555 0115', clientEmail: 'emilia.castro@example.com' },
            { dayOffset: 8, time: '16:00', serviceId: 1, stylistId: 2, clientName: 'Bianca Romero', clientPhone: '11 5555 0116', clientEmail: 'bianca.romero@example.com' },
            { dayOffset: 10, time: '09:30', serviceId: 2, stylistId: 1, clientName: 'Nina Peralta', clientPhone: '11 5555 0117', clientEmail: 'nina.peralta@example.com' }
        ],

        // ---------- BLOQUEOS FICTICIOS DE AGENDA ----------
        demoBlocks: [
            { dayOffset: 4, stylistId: 2, fullDay: false, blockedTimes: ['12:00', '12:30'] },
            { dayOffset: 9, stylistId: 1, fullDay: true, blockedTimes: [] }
        ],

        // ---------- LEGAL ----------
        legal: {
            updated: '1 de diciembre de 2026',
            privacyTitle: 'Política de Privacidad',
            termsTitle: 'Términos y Condiciones',
            disclaimer: 'Atelier Violeta es un negocio ficticio creado con fines de demostración. Los nombres, servicios, precios, reservas y datos de contacto son inventados.'
        }
    };

    window.ATELIER_CONFIG = CONFIG;
})();
