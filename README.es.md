# n8n-nodes-zapclaw

[English](README.md) | [Português (Brasil)](README.pt-BR.md) | Español

Un nodo de la comunidad de [n8n](https://n8n.io) para [ZapClaw](https://zapclaw.app/?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node), un gateway de WhatsApp para empresas sobre la API oficial Cloud de Meta con Coexistencia: el número sigue en la aplicación WhatsApp Business y no necesitas una app propia de Meta.

El paquete tiene dos nodos:

- **ZapClaw** envía mensajes de texto, multimedia y de plantilla por WhatsApp, y lista tus números conectados y tus plantillas aprobadas.
- **ZapClaw Trigger** inicia un flujo cuando ZapClaw entrega un mensaje recibido, un estado de entrega o un evento de la cuenta, después de verificar la firma de cada solicitud.

No tiene dependencias en tiempo de ejecución, no lee variables de entorno ni archivos, y se comunica solo con `https://api.zapclaw.app`.

## Contenido

- [Instalación](#instalación)
- [Credenciales](#credenciales)
- [Nodo ZapClaw](#nodo-zapclaw)
- [ZapClaw Trigger](#zapclaw-trigger)
- [La ventana de 24 horas](#la-ventana-de-24-horas)
- [Errores](#errores)
- [Enlaces y soporte](#enlaces-y-soporte)

## Instalación

**n8n Cloud y el panel de nodos.** Cuando n8n verifique este nodo, busca "ZapClaw" en el panel de nodos del editor y agrégalo. Mientras tanto, usa la vía de n8n autoalojado que se explica abajo.

**n8n autoalojado.** Abre **Settings, Community Nodes, Install**, escribe `n8n-nodes-zapclaw`, acepta el aviso sobre nodos de la comunidad e instala. El paquete también está en npm: `npm install n8n-nodes-zapclaw` en la carpeta `~/.n8n/nodes` funciona igual (reinicia n8n después). Consulta la guía de n8n para [instalar nodos de la comunidad](https://docs.n8n.io/integrations/community-nodes/installation/).

Necesitas una cuenta de ZapClaw con un número de WhatsApp conectado. [Regístrate en zapclaw.app](https://zapclaw.app/?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node).

## Credenciales

### ZapClaw API

Un campo: la **API Key**, que se envía en el encabezado `X-API-Key` en cada solicitud. Créala en el panel de ZapClaw, en **API Keys**; cada clave pertenece a un cliente. La URL base es fija, `https://api.zapclaw.app`, así que no hay nada más que completar. La prueba de la credencial llama a `GET /api/v1/send/numbers`, que solo lee tus números conectados.

### ZapClaw Webhook Signing Secret API

Solo la usa el ZapClaw Trigger. Un campo: el **Signing Secret**, que aparece en la página **Webhook** del panel. Nunca se envía a ningún lado; el disparador lo usa para verificar la firma de las solicitudes entrantes. Si generas un secreto nuevo en el panel, actualiza la credencial de inmediato, o todas las solicitudes serán rechazadas hasta que lo hagas.

## Nodo ZapClaw

Cada operación corresponde a una solicitud de la [API de ZapClaw](https://zapclaw.app/docs.html?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node) y usa el número conectado que eliges en **From** (una lista cargada desde tu cuenta, o una expresión con el número en dígitos y el código de país). Los números se escriben en dígitos con el código de país; se quitan por ti un signo más inicial y los espacios.

La **Idempotency Key** opcional (en Options) se envía en el encabezado `Idempotency-Key`: repetir un envío con la misma clave dentro de 10 minutos devuelve la primera respuesta en lugar de enviar un segundo mensaje. Complétala cuando actives **Retry On Fail**.

Un envío respondido con HTTP 202 y `code: DELIVERY_INDETERMINATE` se devuelve como dato, no como error: Meta no lo aceptó ni lo rechazó, así que el mensaje puede haberse entregado o no. Verifica antes de enviarlo de nuevo.

### Message, Send Text

`POST /api/v1/send/text`

| Campo | Campo de la API | Notas |
| --- | --- | --- |
| From | `from` | El número conectado que envía. |
| To | `to` | El destinatario: dígitos con el código de país, o el BSUID del contacto (el `user_id` del disparador) cuando la persona oculta su número. |
| Text | `text` | Hasta 4096 caracteres. |
| Link Preview | `previewUrl` | Opción. Muestra una vista previa del primer enlace. |
| Reply To | `replyTo` | Opción. Un `wamid` para citar. |

Ejemplo: From `15551234567`, To `15557654321`, Text `Tu pedido va en camino.` Esto solo llega a un contacto dentro de la [ventana de 24 horas](#la-ventana-de-24-horas).

### Message, Send Media

`POST /api/v1/send/media`

| Campo | Campo de la API | Notas |
| --- | --- | --- |
| Media Type | `type` | `image`, `video`, `document`, `audio` o `sticker` (WebP, sin pie de foto). |
| Media URL | `link` | Una URL https pública. Meta descarga el archivo desde ahí. |
| Caption | `caption` | Imagen, video y documento. |
| File Name | `filename` | Solo documento. |

Ejemplo: Media Type `document`, Media URL `https://example.com/factura-1042.pdf`, Caption `Factura 1042`, File Name `factura-1042.pdf`. El contenido multimedia de formato libre también está sujeto a la ventana de 24 horas.

### Message, Send Template

`POST /api/v1/send/template`

| Campo | Campo de la API | Notas |
| --- | --- | --- |
| Template Name | `templateName` | Una plantilla aprobada. |
| Language | `language` | Por ejemplo `en_US`, `es_MX` o `pt_BR`. |
| Body Variables | `variables.body` | Deja Name vacío para variables `{{1}}`, `{{2}}`, en orden; completa Name para variables con nombre. |
| Button Variables | `variables.buttons` | Índice del botón (0-9) y valor. |
| Header Variable | `variables.header` | Opción. La única variable de texto de un encabezado de texto. |
| Header Media URL | `headerMediaUrl` | Opción. El contenido de un encabezado de imagen, video o documento (https). |

Ejemplo: Template Name `order_update`, Language `es_MX`, Body Variables `Ana` y `#1042` para "Hola {{1}}, tu pedido {{2}} fue enviado." Una plantilla puede iniciar una conversación fuera de la ventana de 24 horas. Solo se pueden enviar plantillas aprobadas, y solo a personas que dieron su consentimiento.

### Number, Get Many

`GET /api/v1/send/numbers`. Devuelve un elemento por número conectado: `from`, `displayPhoneNumber`, `displayName`, `canSend`, `messagingTier`, `coexistence`, los problemas de la cuenta y más.

### Template, Get Many

`GET /api/v1/send/templates`. Devuelve un elemento por plantilla aprobada, con su cuerpo, encabezado, pie, botones y las variables de cada una, para que armes las variables de Send Template. Filtros opcionales: Category, From, Language y Name Contains.

## ZapClaw Trigger

Un disparador por webhook. ZapClaw envía cada mensaje que reciben tus números, cada estado de entrega y cada evento de la cuenta a la URL de webhook que defines en el panel, firmado con `X-ZapClaw-Signature`. El disparador inicia un flujo con el contenido de cada solicitud válida como elemento de salida.

**La verificación de la firma.** El encabezado es `sha256=` seguido del HMAC-SHA256 en hexadecimal del cuerpo sin procesar de la solicitud, con tu secreto de firma. El disparador lo calcula sobre los bytes exactos que recibió n8n (nunca sobre una copia del JSON serializada de nuevo), compara en tiempo constante con el `crypto` integrado de Node y responde HTTP 401 sin iniciar el flujo cuando el encabezado falta, está mal formado o es incorrecto.

**Eventos.** Elige qué tipos de evento inician el flujo; por defecto son todos:

| Opción | Evento |
| --- | --- |
| Message Received | `message.received`, un mensaje que un contacto envió a tu número |
| Message Status | `message.status`, `sent`, `delivered`, `read` o `failed` de un mensaje que enviaste |
| Message Echo | `message.echo`, un mensaje que la empresa envió desde la aplicación WhatsApp Business |
| Account Event | `account.<campo>`, como bloqueos, restricciones y actualizaciones de plantillas |

Un evento firmado que no seleccionaste se confirma con HTTP 200 y no inicia nada, para que ZapClaw no lo reintente.

### Configuración del disparador

La configuración de webhook de ZapClaw está en el panel a propósito: una clave de API no debe poder redirigir a dónde van los mensajes de una empresa. Por eso el disparador no se registra solo. Copias su URL en el panel una sola vez.

1. Crea la credencial **ZapClaw Webhook Signing Secret API** y pega el secreto de firma de la página **Webhook** del panel de ZapClaw.
2. Agrega el **ZapClaw Trigger** a un flujo y selecciona esa credencial.
3. Abre el nodo y copia la **Production URL** (solo recibe solicitudes mientras el flujo está activo).
4. En el panel, abre **Webhook**, elige un endpoint personalizado, pega la URL y guarda. Elige ahí también los eventos que quieres.
5. Activa el flujo. Usa el botón **Send test event** del panel para comprobar la conexión; el disparador siempre deja pasar ese evento de prueba.

**Probar una ejecución.** La **Test URL** del nodo solo escucha mientras el editor espera un evento de prueba (haz clic en **Listen for test event** o en **Execute workflow**), y luego por una sola solicitud. Para probar un flujo con datos reales, pega la Test URL en el panel, haz clic en Listen for test event, envía un mensaje de WhatsApp a tu número y la ejecución aparece en el editor. Vuelve a pegar la Production URL antes de activar el flujo. Mantén **All Events** seleccionado mientras pruebas.

Un webhook de ZapClaw recibe los eventos de todos los números conectados a la cuenta; `account.phone_number_id` en el contenido indica de cuál es. Consulta la [documentación del webhook](https://zapclaw.app/docs.html?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node#webhook-signature) para ver los contenidos, los reintentos y la firma.

## La ventana de 24 horas

WhatsApp solo permite mensajes de formato libre (texto y contenido multimedia) dentro de las 24 horas siguientes al último mensaje del contacto a tu número: la ventana de atención al cliente. Fuera de ella, ZapClaw responde HTTP 422 con `code: WINDOW_CLOSED` y el nodo se detiene con ese error. Inicia la conversación con una plantilla aprobada (Message, Send Template). Escribe solo a personas que dieron su consentimiento; este paquete es para uso empresarial, como avisos de pedidos, atención al cliente y recordatorios de citas, no para envíos masivos a personas que no los pidieron.

## Errores

Cuando ZapClaw rechaza una solicitud, el nodo falla con el mensaje de la propia API y muestra el `code` (por ejemplo `WINDOW_CLOSED`, `MESSAGE_UNDELIVERABLE` o `message_quota_exceeded`), el `meta_code` de Meta cuando lo hay, el estado HTTP y el ID de la solicitud para citar al soporte. Decide por el código, no por el texto. Con **Continue On Fail**, el mensaje de error va al elemento de salida.

## Enlaces y soporte

- ZapClaw: https://zapclaw.app/?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node
- Documentación de la API y del webhook: https://zapclaw.app/docs.html?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node
- Problemas de cuenta, plan o número: https://app.zapclaw.app/support/new
- Errores e ideas sobre este paquete: [issues de GitHub](https://github.com/zapclaw/n8n-nodes-zapclaw/issues)
- Reportes de seguridad: consulta [SECURITY.md](SECURITY.md)

## Licencia

[MIT](LICENSE)
