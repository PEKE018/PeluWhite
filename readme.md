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
| Base de datos del negocio | No hay backend ni Firebase en el proyecto; `window.db` queda en `null` |
| Firestore | Las lecturas/escrituras están bloqueadas por `DEMO` en `app.js` |
| Backend / Cloud Functions | `apiFetch()` lanza error si algo intenta llamarlo en demo |
| Google Calendar | Conexión, estado y desconexión desactivados; no hay eventos reales |
| Emails | No se envían invitaciones; solo se ofrece un archivo `.ics` local |
| Datos mezclados | `localStorage` aislado con el prefijo `atelier_violeta_demo_` |
| Credenciales en el repo | No hay credenciales ni configuración de Firebase en el repositorio |
| Deploy en Vercel | Sitio 100% estático: sin build, sin servidor, sin variables de entorno |

Las reservas ficticias se regeneran si todas quedaron en el pasado, para que la agenda y el
panel sigan mostrando actividad. No se usa ninguna base de datos de producción.

### Hallazgos de la auditoría inicial

- `index.html` exponía la configuración del proyecto Firebase real (incluida la API key web). Fue
  eliminada de la demo.
- La identidad, los servicios, los precios y el contacto estaban hardcodeados en HTML y JS.
- El backend de Firebase, las reglas de Firestore y la integración de EmailJS se eliminaron del
  repositorio: no se usaban en la demo y solo agregaban dependencias y fallos de despliegue.
- La contraseña de administración se valida en el cliente: la demo lo asume como limitación y el
  panel es solo una simulación.

---

## 3. Arquitectura de configuración white label

```
atelier-violeta-demo/
├── config.js                 # ÚNICA fuente de identidad y datos del negocio
├── site.js                   # Aplica tema, marca, contacto y horarios al DOM
├── app.js                    # Lógica de reservas, agenda, admin y validaciones
├── index.html                # Cliente + panel administrativo
├── styles.css                # Sistema visual (variables desde config.js)
├── legal.css / privacidad.html / terminos.html
├── package.json / vercel.json / .vercelignore
└── readme.md / START-LOCAL.bat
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

## 7. Publicar en Vercel

El proyecto es un sitio estático: no requiere build, backend ni variables de entorno.

1. Importar el repositorio en Vercel.
2. Root Directory: `./` (raíz del repo). Framework Preset: **Other**.
3. Build Command: vacío. Output Directory: vacío (o `.`).
4. Node.js Version: 26.x (fijada en `package.json` → `engines`).
5. Deploy.

`vercel.json` ya declara `framework: null`, `buildCommand: null` y `outputDirectory: "."`.
No hay que configurar nada más.

---

## 8. Verificaciones realizadas

- `node --check` sobre `app.js`, `config.js` y `site.js`.
- Validación de `package.json` y `vercel.json` como JSON, y servidor local con `index.html`,
  páginas legales y recursos respondiendo 200.
- Búsqueda de referencias al negocio original, dominios reales y credenciales en la demo.
- Revisión de que el repositorio no contiene backend, reglas de Firestore ni claves.

La interfaz no fue inspeccionada visualmente en un navegador real en este entorno; se recomienda
abrirla en escritorio y móvil antes de presentarla a un cliente.

---

## 9. Licencia

Proyecto privado de demostración. Contactar al autor para uso comercial.
