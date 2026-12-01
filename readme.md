# Atelier Violeta — Demo White Label de Turnos

Demostración comercial de un sistema de reservas white label para peluquerías, barberías y
estudios de belleza. Evoluciona la aplicación existente de turnos conservando su arquitectura
y funcionalidades, con una identidad visual nueva y una configuración centralizada.

**Este proyecto es independiente del producto publicado.** No comparte proyecto de Firebase,
base de datos, backend ni cuenta de Google Calendar con el negocio original.

- **Negocio ficticio:** Atelier Violeta
- **Autor:** Valentín Escudero
- **Modo por defecto:** demostración aislada (`demoMode: true`)

---

## 1. Ejecutar localmente

Requisitos: Node.js 18+ (o Python 3).

```bash
# Opción A — sin instalar nada
npx --yes serve -l 8080 .

# Opción B — servidor estático de Python
python -m http.server 8080
```

Abrir `http://localhost:8080`.

En Windows también podés ejecutar `START-LOCAL.bat`.

**Panel administrativo:** botón de ajustes al pie del sitio.
**Contraseña demo:** `demo2026` (definida en `config.js`).

No se requiere Firebase, backend ni variables de entorno para probar la demo.

---

## 2. Aislamiento de la demostración

La demo **no** se conecta a nada real:

| Riesgo | Cómo se evita |
|--------|---------------|
| Base de datos del negocio | `demoMode: true` y `window.db = null`; Firebase no se inicializa |
| Firestore | Todas las lecturas/escrituras están bloqueadas por `DEMO` en `app.js` |
| Backend / Cloud Functions | `apiFetch()` lanza error si algo intenta llamarlo en demo |
| Google Calendar | Conexión, estado y desconexión desactivados; no hay eventos reales |
| Emails | No se envían invitaciones; solo se ofrece un archivo `.ics` local |
| Datos mezclados | `localStorage` aislado con el prefijo `atelier_violeta_demo_` |
| Credenciales en el repo | Se eliminó la configuración real del HTML; `firebase-config.js` está ignorado |
| Deploy accidental del producto | La raíz del repo publicado ignora esta carpeta en `firebase.json` |

Las reservas ficticias se regeneran si todas quedaron en el pasado, para que la agenda y el
panel sigan mostrando actividad. No se usa ninguna base de datos de producción.

### Hallazgos de la auditoría inicial

- `index.html` exponía la configuración del proyecto Firebase real (incluida la API key web). Fue
  eliminada de la demo.
- La identidad, los servicios, los precios y el contacto estaban hardcodeados en HTML y JS.
- El backend y las reglas de Firestore pertenecían al negocio original y no se reutilizan.
- `firestore.rules` permite escritura pública: **no usar como está en producción**. Antes de un
  lanzamiento real hay que implementar autenticación y reglas por rol.
- La contraseña de administración se valida en el cliente: la demo lo asume como limitación y el
  panel es solo una simulación.

> Recomendación: rotar la API key del proyecto original y revisar las reglas de Firestore de
> producción, ya que estuvieron expuestas en el repositorio.

---

## 3. Arquitectura de configuración white label

```
atelier-violeta-demo/
├── config.js                 # ÚNICA fuente de identidad y datos del negocio
├── site.js                   # Aplica tema, marca, contacto y horarios al DOM
├── firebase-init.js          # Inicializa Firebase solo fuera del modo demo
├── firebase-config.example.js# Ejemplo de credenciales (no versionar las reales)
├── app.js                    # Lógica de reservas, agenda, admin y validaciones
├── index.html                # Cliente + panel administrativo
├── styles.css                # Sistema visual (variables desde config.js)
├── legal.css / privacidad.html / terminos.html
├── firestore.rules
└── functions/                # Backend opcional para Google Calendar
```

### Qué se centraliza en `config.js`

- `brand`: nombre, monograma, descriptor, tagline, descripción, autor.
- `theme`: colores y tipografías.
- `contact`: teléfono, WhatsApp, email, Instagram, dirección y mapa.
- `hours`: horario por día (lunes a viernes, sábados, domingos cerrado).
- `policies`: anticipación para reservar/cancelar e intervalo entre turnos.
- `services`: nombre, descripción, duración, precio y categoría.
- `stylists`: nombre, rol, iniciales, estado y email.
- `demoAppointments` / `demoBlocks`: datos ficticios relativos a la fecha actual.
- `demoMode`, `storageNamespace` y contraseña de la demo.

`app.js` no contiene nombres de marca, colores ni precios.

---

## 4. Cambiar de identidad a otra peluquería

1. Editar `config.js`:
   - `brand.name`, `brand.monogram`, `brand.descriptor`, `brand.tagline`, `brand.description`.
   - `theme.colors` y `theme.fonts` (opcional).
   - `contact` y `hours`.
   - `services` y `stylists` con sus precios y duraciones.
   - `storageNamespace` (usar uno distinto por cliente).
   - `demo.adminPassword`.
2. Si se cambia la paleta, no hace falta tocar CSS: `site.js` la inyecta como variables.
3. Ajustar las páginas legales (`privacidad.html`, `terminos.html`) con los datos reales del
   negocio y revisión legal.
4. Reemplazar los datos de `demoAppointments` si se quiere otra muestra de agenda.
5. Ejecutar y verificar reserva, cancelación, panel y disponibilidad.

No se requiere modificar `app.js` para cambiar de marca.

---

## 5. Funcionalidades conservadas

- Flujo de reserva en 4 pasos: servicio → profesional → fecha/hora → datos → confirmación.
- Calendario propio con días laborales, feriados bloqueados y horarios disponibles.
- Validación de anticipación mínima y prevención de reservas duplicadas.
- Consulta y cancelación de turnos por teléfono.
- Panel admin: turnos, servicios, profesionales, disponibilidad, horarios, precios y políticas.
- CRUD de servicios y profesionales, bloqueo de días completos o franjas horarias.
- Google Calendar integrado en el backend, preparado para un entorno separado.
- Generación de archivo `.ics` para agregar el turno a un calendario personal.

## 6. Funcionalidades pendientes / próximos pasos

- Autenticación real de administración (hoy es una contraseña de demo en cliente).
- Reglas de Firestore por rol y endurecimiento de seguridad.
- Multi-tenant completo (hoy la personalización es por configuración, no por inquilino).
- Notificaciones reales por WhatsApp/SMS y recordatorios automáticos.
- Pagos o señas online.
- Tests automatizados de la lógica de disponibilidad y del backend.
- Verificación visual en navegadores reales y auditoría de accesibilidad.

---

## 7. Probar la integración real (entorno aislado)

La demo no lo necesita. Para probar Google Calendar sin tocar producción:

1. Crear un proyecto de Firebase **nuevo** para pruebas.
2. Copiar `firebase-config.example.js` como `firebase-config.js` y completar sus datos.
3. Copiar `functions/.env.example` como `functions/.env` y completar el entorno.
4. Configurar `GOOGLE_CLIENT_SECRET` con `firebase functions:secrets:set`.
5. En `config.js`, poner `demoMode: false`.
6. Desplegar **solo** en el proyecto de prueba: `firebase use TU_PROYECTO_DE_PRUEBA` y
   `firebase deploy`.
7. Autorizar el calendario desde el panel con una cuenta de prueba.

Nunca reutilizar el proyecto, los tokens ni las credenciales del negocio publicado.

---

## 8. Verificaciones realizadas

- `node --check` sobre `app.js`, `config.js`, `site.js` y `firebase-init.js`.
- Servidor local y carga de `index.html`, páginas legales y recursos.
- Búsqueda de referencias al negocio original, dominios reales y credenciales en la demo.
- Revisión de que la raíz del producto publicado quedó sin cambios funcionales y con la demo
  excluida del hosting.

La interfaz no fue inspeccionada visualmente en un navegador real en este entorno; se recomienda
abrirla en escritorio y móvil antes de presentarla a un cliente.

---

## 9. Licencia

Proyecto privado de demostración. Contactar al autor para uso comercial.
