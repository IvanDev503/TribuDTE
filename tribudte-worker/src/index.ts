import {
  crearWorker,
  exigir,
  type Bindings,
  type CorreoCuenta,
  type Extension,
  type OpcionesPdf,
} from "../../server/src/sdk-extensiones";

type MailBindings = Bindings & {
  MAIL_PROVIDER?: string;
  MAIL_FROM?: string;
  RESEND_API_KEY?: string;
  SMTP_RELAY_URL?: string;
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  DEV_MAILBOX_URL?: string;
  DEV_MAILBOX_TOKEN?: string;
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] || char);

const MARCA_TABLE = `CREATE TABLE IF NOT EXISTS tribudte_marca (
  organization_id TEXT PRIMARY KEY,
  logo_base64 TEXT,
  logo_type TEXT,
  updated_at INTEGER NOT NULL
)`;

async function ensureMarcaTable(db: D1Database) {
  await db.prepare(MARCA_TABLE).run();
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function parseLogo(value: string): { base64: string; type: "png" | "jpg"; bytes: Uint8Array } {
  const match = value.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) throw new Error("El logo debe ser PNG o JPG en formato base64.");
  const type = match[1]!.toLowerCase() === "png" ? "png" : "jpg";
  const base64 = match[2]!;
  if (base64.length > 350_000) throw new Error("El logo no puede superar 256 KB.");
  const bytes = decodeBase64(base64);
  const png = type === "png" && bytes.length >= 4 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
  const jpg = type === "jpg" && bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (!png && !jpg) throw new Error("El archivo de logo no es una imagen válida.");
  return { base64, type, bytes };
}

function subjectFor(type: CorreoCuenta["tipo"]): string {
  return {
    verificar: "Confirma tu correo en TribuDTE",
    restablecer: "Restablece tu contraseña de TribuDTE",
    clave_cambiada: "Tu contraseña de TribuDTE cambió",
    bienvenida: "Bienvenido a TribuDTE",
  }[type];
}

function messageFor(message: CorreoCuenta) {
  const action = "url" in message ? message.url : undefined;
  const intro = {
    verificar: "Confirma tu correo para activar tu cuenta.",
    restablecer: "Usa este enlace para definir una nueva contraseña.",
    clave_cambiada: "Tu contraseña fue actualizada. Si no fuiste tú, recupera el acceso cuanto antes.",
    bienvenida: "Tu cuenta ya está lista para usar TribuDTE.",
  }[message.tipo];
  const text = `Hola ${message.nombre || ""},\n\n${intro}${action ? `\n\nEnlace: ${action}` : ""}\n\nTribuDTE`;
  const html = `<p>Hola ${escapeHtml(message.nombre || "")},</p><p>${escapeHtml(intro)}</p>${action ? `<p><a href="${escapeHtml(action)}">Continuar en TribuDTE</a></p>` : ""}<p>TribuDTE</p>`;
  return { actionUrl: action, text, html };
}

async function sendWithResend(env: MailBindings, message: CorreoCuenta, content: ReturnType<typeof messageFor>) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM || "TribuDTE <no-reply@tribudte.local>", to: [message.correo], subject: subjectFor(message.tipo), text: content.text, html: content.html }),
  });
  if (!response.ok) throw new Error(`Resend respondió ${response.status}`);
}

async function sendWithRelay(env: MailBindings, message: CorreoCuenta, content: ReturnType<typeof messageFor>) {
  const response = await fetch(env.SMTP_RELAY_URL as string, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM, to: message.correo, subject: subjectFor(message.tipo), type: message.tipo, text: content.text, html: content.html }),
  });
  if (!response.ok) throw new Error(`El relay SMTP respondió ${response.status}`);
}

async function sendToDevMailbox(env: MailBindings, message: CorreoCuenta, content: ReturnType<typeof messageFor>) {
  const response = await fetch(env.DEV_MAILBOX_URL || `${env.APP_URL}/api/dev-mailbox`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(env.DEV_MAILBOX_TOKEN ? { "x-dev-mailbox-token": env.DEV_MAILBOX_TOKEN } : {}) },
    body: JSON.stringify({ to: message.correo, subject: subjectFor(message.tipo), type: message.tipo, sentAt: new Date().toISOString(), ...content }),
  });
  if (!response.ok) throw new Error(`El buzón local respondió ${response.status}`);
}

const extension: Extension = {
  id: "tribudte",
  api: (router) => {
    router.get("/marca", async (c) => {
      exigir(c.var.ctx, "emisor:read");
      await ensureMarcaTable(c.env.DB);
      const marca = await c.env.DB.prepare("SELECT logo_type, logo_base64 FROM tribudte_marca WHERE organization_id = ?1")
        .bind(c.var.ctx.actor.organizationId)
        .first<{ logo_type: "png" | "jpg" | null; logo_base64: string | null }>();
      return c.json({
        logo: marca?.logo_type && marca.logo_base64
          ? { disponible: true, tipo: marca.logo_type, dataUrl: `data:image/${marca.logo_type === "jpg" ? "jpeg" : "png"};base64,${marca.logo_base64}` }
          : null,
      });
    });
    router.put("/marca/logo", async (c) => {
      exigir(c.var.ctx, "emisor:write");
      const body = (await c.req.json()) as { dataUrl?: string };
      if (!body.dataUrl) return c.json({ error: { message: "Selecciona un logo." } }, 400);
      let logo: ReturnType<typeof parseLogo>;
      try {
        logo = parseLogo(body.dataUrl);
      } catch (error) {
        return c.json({ error: { message: error instanceof Error ? error.message : "Logo inválido." } }, 400);
      }
      await ensureMarcaTable(c.env.DB);
      await c.env.DB.prepare(`INSERT INTO tribudte_marca (organization_id, logo_base64, logo_type, updated_at)
        VALUES (?1, ?2, ?3, ?4)
        ON CONFLICT(organization_id) DO UPDATE SET logo_base64 = excluded.logo_base64, logo_type = excluded.logo_type, updated_at = excluded.updated_at`)
        .bind(c.var.ctx.actor.organizationId, logo.base64, logo.type, Date.now())
        .run();
      return c.json({ ok: true, logo: { disponible: true, tipo: logo.type, dataUrl: `data:image/${logo.type === "jpg" ? "jpeg" : "png"};base64,${logo.base64}` } });
    });
    router.delete("/marca/logo", async (c) => {
      exigir(c.var.ctx, "emisor:write");
      await ensureMarcaTable(c.env.DB);
      await c.env.DB.prepare("DELETE FROM tribudte_marca WHERE organization_id = ?1")
        .bind(c.var.ctx.actor.organizationId)
        .run();
      return c.json({ ok: true });
    });
  },
  opcionesPdf: async (ctx): Promise<OpcionesPdf | null> => {
    await ensureMarcaTable(ctx.env.DB);
    const [marca, emisor, usuario] = await Promise.all([
      ctx.env.DB.prepare("SELECT logo_base64, logo_type FROM tribudte_marca WHERE organization_id = ?1")
        .bind(ctx.actor.organizationId)
        .first<{ logo_base64: string | null; logo_type: "png" | "jpg" | null }>(),
      ctx.env.DB.prepare("SELECT responsable_nombre, responsable_tipo_doc, responsable_num_doc FROM emisor WHERE organization_id = ?1")
        .bind(ctx.actor.organizationId)
        .first<{ responsable_nombre: string | null; responsable_tipo_doc: string | null; responsable_num_doc: string | null }>(),
      ctx.actor.tipo === "usuario"
        ? ctx.env.DB.prepare("SELECT name FROM user WHERE id = ?1")
            .bind(ctx.actor.id)
            .first<{ name: string | null }>()
        : Promise.resolve(null),
    ]);
    return {
      productor: "TribuDTE",
      ...(marca?.logo_base64 && marca.logo_type
        ? { logo: { bytes: decodeBase64(marca.logo_base64), tipo: marca.logo_type } }
        : {}),
      ...((usuario?.name || emisor?.responsable_nombre)
        ? { responsable: { nombre: usuario?.name || emisor?.responsable_nombre || "", tipoDocumento: usuario?.name ? null : emisor?.responsable_tipo_doc, numeroDocumento: usuario?.name ? null : emisor?.responsable_num_doc } }
        : {}),
    };
  },
  correosDeCuenta: (rawEnv) => {
    const env = rawEnv as MailBindings;
    return async (message) => {
      const content = messageFor(message);
      if (env.MAIL_PROVIDER === "resend" && env.RESEND_API_KEY) return sendWithResend(env, message, content);
      if (env.MAIL_PROVIDER === "smtp-relay" && env.SMTP_RELAY_URL) return sendWithRelay(env, message, content);
      return sendToDevMailbox(env, message, content);
    };
  },
};

export default crearWorker([extension]);
