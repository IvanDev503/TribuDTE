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

## Correo en producción

Usa una de estas opciones mediante variables de entorno:

- `MAIL_PROVIDER=resend`, `RESEND_API_KEY` y `MAIL_FROM`.
- `MAIL_PROVIDER=smtp-relay`, `SMTP_RELAY_URL` y `MAIL_FROM` para un relay HTTP que entregue por SMTP. `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` y `SMTP_PASS` quedan disponibles para la configuración del relay.

Si no se indica proveedor, el Worker usa `DEV_MAILBOX_URL` para desarrollo local.
