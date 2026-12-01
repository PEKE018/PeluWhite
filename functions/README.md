# Backend — Cloud Functions (opcional)

API Express para el sistema de turnos white label: reservas, cancelaciones y sincronización
con Google Calendar. Se despliega como una única función HTTP (`api`, región
`southamerica-east1`) y se publica bajo `/api/**` mediante una rewrite de Firebase Hosting.

**La demo pública no usa este backend.** Solo se activa al pasar `demoMode: false` en
`config.js` y conectar un proyecto de Firebase propio.

## Endpoints

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/health` | Estado del backend |
| POST | `/api/appointments` | Crea turno (y evento en Google Calendar) |
| GET | `/api/appointments` · `/api/appointments/:id` | Lista / obtiene turnos |
| DELETE | `/api/appointments/:id` | Cancela turno y borra el evento de Calendar |
| PATCH | `/api/appointments/:id/status` | Cambia el estado (`confirmed`, `completed`, `pending`) |
| GET | `/api/debug` · `/api/debug?calendar=1` | Diagnóstico y prueba real de Calendar |
| GET | `/api/auth/google/:stylistId` | Devuelve la URL de autorización de Google |
| GET | `/api/auth/google/callback` | Callback de OAuth (guarda tokens en Firestore) |
| GET | `/api/auth/status/:stylistId` | ¿Calendario conectado? |
| DELETE | `/api/auth/disconnect/:stylistId` | Desconecta el calendario |
| POST/PUT/DELETE | `/api/calendar/...` | Operaciones directas sobre eventos |

## Configuración

| Variable | Cómo se define | Valor |
|----------|----------------|-------|
| `GOOGLE_CLIENT_ID` | `firebase deploy` lo pregunta la primera vez (o va en `functions/.env`) | ID de cliente OAuth propio del entorno de prueba |
| `GOOGLE_CLIENT_SECRET` | Secret Manager: `firebase functions:secrets:set GOOGLE_CLIENT_SECRET` | Secreto del cliente OAuth |
| `REDIRECT_URI` | `functions/.env` | `http://localhost:5000/api/auth/google/callback` en local |
| `FRONTEND_URL` | `functions/.env` | URL del frontend del entorno de prueba |
| `ALLOWED_ORIGINS` | `functions/.env` | Orígenes permitidos separados por coma |
| `PRIMARY_STYLIST_KEY` | Opcional (`functions/.env`) | `demo-primary` |

Firestore se accede con las credenciales del propio proyecto (Admin SDK): no hace falta
service account ni archivo JSON.

## Comandos

```bash
cd functions
npm install
firebase functions:secrets:set GOOGLE_CLIENT_SECRET
cd ..
firebase emulators:start --only functions,hosting
```

> Nunca reutilices el proyecto de Firebase, la cuenta OAuth ni los tokens del negocio real
> para probar la demo. Usá un proyecto separado.
