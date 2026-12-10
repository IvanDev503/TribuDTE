# TribuDTE Worker

Distribución propietaria del Worker que compone `openfactura/server` con el envío de correos de cuenta.

## Desarrollo local

Levanta primero `tribudte-web` en `http://localhost:3000` y luego, desde esta carpeta:

```powershell
bun --bun x wrangler dev --config wrangler.jsonc --port 8788 --persist-to ..\server\.wrangler\state
```

El buzón de desarrollo queda disponible en:

```text
http://localhost:3000/api/dev-mailbox
```

Los usuarios que ya existían en la D1 local fueron marcados como confirmados antes de activar esta distribución.

## Cargar tres empresas demo

Con el panel y el Worker levantados, ejecuta desde esta carpeta:

```powershell
bun run seed:demo
```

El script crea tres organizaciones ficticias, un usuario propietario por empresa, emisor en ambiente
`00`, credenciales MH simuladas, una sucursal adicional, clientes, productos y dos facturas de prueba
por empresa. Usa los correos y la contraseña siguientes:

| Empresa | Usuario | Contraseña |
| --- | --- | --- |
| Café Montaña | `ana.montana@demo.tribudte.local` | `Demo-TribuDTE-2026!` |
| Soluciones Digitales del Pacífico | `carlos.digital@demo.tribudte.local` | `Demo-TribuDTE-2026!` |
| Comercial La Plaza | `lucia.plaza@demo.tribudte.local` | `Demo-TribuDTE-2026!` |

Como es una carga sintética local, el script marca estas tres cuentas como confirmadas directamente en
la D1 local después del registro. No usa certificados, contraseñas de Hacienda ni datos de clientes
reales. Para cambiar la contraseña o la ruta del Worker:

```powershell
$env:SEED_PASSWORD = "Otra-Clave-Demo-2026!"
$env:SEED_API_URL = "http://127.0.0.1:8788"
bun run seed:demo
```

Si Wrangler no está instalado en `node_modules`, define `SEED_WRANGLER_PATH` con la ruta a
`wrangler/bin/wrangler.js` antes de ejecutar el seed.

## Correo en producción

Usa una de estas opciones mediante variables de entorno:

- `MAIL_PROVIDER=resend`, `RESEND_API_KEY` y `MAIL_FROM`.
- `MAIL_PROVIDER=smtp-relay`, `SMTP_RELAY_URL` y `MAIL_FROM` para un relay HTTP que entregue por SMTP. `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` y `SMTP_PASS` quedan disponibles para la configuración del relay.

Si no se indica proveedor, el Worker usa `DEV_MAILBOX_URL` para desarrollo local.
