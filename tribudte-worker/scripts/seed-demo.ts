const API_URL = process.env.SEED_API_URL ?? 'http://127.0.0.1:8788'
const PASSWORD = process.env.SEED_PASSWORD ?? 'Demo-TribuDTE-2026!'
const WRANGLER = process.env.SEED_WRANGLER_PATH ?? 'C:/Users/sistemas/AppData/Local/npm-cache/_npx/3ff0d5ec0aa752e6/node_modules/wrangler/bin/wrangler.js'

type Company = {
  company: string; email: string; name: string; nit: string; nrc: string
  activity: string; activityCode: string; department: string; municipio: string; distrito: string
  address: string; phone: string
  products: Array<{ code: string; description: string; price: number; type: 1 | 2 }>
  customers: Array<{ name: string; document: string; email: string }>
}

const companies: Company[] = [
  {
    company: 'Café Montaña, S.A. de C.V.', email: 'ana.montana@demo.tribudte.local', name: 'Ana Martínez',
    nit: '06142907861023', nrc: '2456789', activity: 'Venta al por mayor de café y alimentos', activityCode: '46301',
    department: '06', municipio: '23', distrito: '14', address: 'Colonia Escalón, Calle La Montaña #120', phone: '22112211',
    products: [{ code: 'CAFE-250', description: 'Café tostado de altura 250 g', price: 6.5, type: 1 }, { code: 'CAFE-1KG', description: 'Café tostado de altura 1 kg', price: 18, type: 1 }, { code: 'CAT-COFFEE', description: 'Servicio de coffee break corporativo', price: 85, type: 2 }],
    customers: [{ name: 'Hotel Los Volcanes, S.A. de C.V.', document: '06142907861031', email: 'compras@losvolcanes.demo' }, { name: 'Oficinas Centroamérica, S.A. de C.V.', document: '06142907861040', email: 'administracion@oficinasca.demo' }],
  },
  {
    company: 'Soluciones Digitales del Pacífico, S.A. de C.V.', email: 'carlos.digital@demo.tribudte.local', name: 'Carlos Hernández',
    nit: '06142907861032', nrc: '3567890', activity: 'Actividades de programación informática', activityCode: '62010',
    department: '05', municipio: '26', distrito: '11', address: 'Santa Elena, Boulevard Orden de Malta #45', phone: '22334455',
    products: [{ code: 'WEB-001', description: 'Desarrollo y configuración de sitio web', price: 450, type: 2 }, { code: 'SOP-001', description: 'Soporte técnico mensual', price: 125, type: 2 }, { code: 'DOM-001', description: 'Dominio y alojamiento anual', price: 95, type: 1 }],
    customers: [{ name: 'Distribuidora El Faro, S.A. de C.V.', document: '06142907861058', email: 'compras@elfaro.demo' }, { name: 'Clínica Vida Integral, S.A. de C.V.', document: '06142907861067', email: 'contabilidad@vidaintegral.demo' }],
  },
  {
    company: 'Comercial La Plaza, S.A. de C.V.', email: 'lucia.plaza@demo.tribudte.local', name: 'Lucía Rodríguez',
    nit: '06142907861041', nrc: '4678901', activity: 'Venta al por menor en almacenes', activityCode: '47119',
    department: '12', municipio: '21', distrito: '01', address: 'Barrio El Centro, Avenida Roosevelt #230', phone: '26667788',
    products: [{ code: 'HOG-001', description: 'Organizador plástico multiuso', price: 12.75, type: 1 }, { code: 'HOG-002', description: 'Lámpara LED de escritorio', price: 24.9, type: 1 }, { code: 'HOG-003', description: 'Set de recipientes herméticos', price: 19.5, type: 1 }],
    customers: [{ name: 'Constructora Oriente, S.A. de C.V.', document: '06142907861076', email: 'compras@constructororiente.demo' }, { name: 'Restaurante El Parque, S.A. de C.V.', document: '06142907861085', email: 'admin@elparque.demo' }],
  },
]

function cookieHeader(response: Response) {
  const values = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [response.headers.get('set-cookie') ?? '']
  return values.filter(Boolean).map((value) => value.split(';')[0]).join('; ')
}

async function request<T>(path: string, init: RequestInit = {}, cookie = ''): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, { ...init, headers: { Origin: API_URL, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(init.headers ?? {}) } })
  const text = await response.text()
  let body: unknown
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path} (${response.status}): ${JSON.stringify(body)}`)
  return body as T
}

async function markDemoUserVerified(userId: string) {
  const sql = `UPDATE user SET email_verified = 1, updated_at = unixepoch('subsecond') * 1000 WHERE id = '${userId}'`
  const process = Bun.spawn(['npx', '--yes', 'node@22.12.0', WRANGLER, 'd1', 'execute', 'DB', '--local', '--persist-to', '..\\server\\.wrangler\\state', '--command', sql, '--config', 'wrangler.jsonc'], { stdout: 'pipe', stderr: 'pipe' })
  const exitCode = await process.exited
  if (exitCode !== 0) throw new Error(`No se pudo confirmar el usuario demo en D1 local: ${await new Response(process.stderr).text()}`)
}

async function createAccount(company: Company) {
  const signup = await request<{ user?: { id: string } }>('/api/auth/sign-up/email', { method: 'POST', body: JSON.stringify({ name: company.name, email: company.email, password: PASSWORD }) })
  if (!signup.user?.id) throw new Error(`El registro no devolvió usuario para ${company.email}`)
  await markDemoUserVerified(signup.user.id)
  const login = await fetch(`${API_URL}/api/auth/sign-in/email`, { method: 'POST', headers: { Origin: API_URL, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: company.email, password: PASSWORD }) })
  if (!login.ok) throw new Error(`No se pudo iniciar sesión con ${company.email}: ${await login.text()}`)
  const cookie = cookieHeader(login)
  if (!cookie) throw new Error(`No se recibió sesión para ${company.email}`)
  const org = await request<{ id: string }>('/api/auth/organization/create', { method: 'POST', body: JSON.stringify({ name: company.company, slug: company.company.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-demo' }) }, cookie)
  await request('/api/auth/organization/set-active', { method: 'POST', body: JSON.stringify({ organizationId: org.id }) }, cookie)
  return { cookie, organizationId: org.id }
}

async function seedCompany(company: Company) {
  const account = await createAccount(company)
  await request('/api/v1/emisor', { method: 'PUT', body: JSON.stringify({ nit: company.nit, nrc: company.nrc, nombre: company.company, nombreComercial: company.company.split(',')[0], codActividad: company.activityCode, descActividad: company.activity, departamento: company.department, municipio: company.municipio, distrito: company.distrito, complemento: company.address, telefono: company.phone, correo: company.email, responsableNombre: company.name, responsableTipoDoc: '13', responsableNumDoc: '012345678' }) }, account.cookie)
  await request('/api/v1/emisor/credenciales-prueba', { method: 'POST', body: '{}' }, account.cookie)
  const branches = await request<Array<{ id: string; codMh: string }>>('/api/v1/establecimientos', { method: 'POST', body: JSON.stringify({ nombre: 'Sucursal principal', tipo: '01', codMh: 'S002', codInterno: 'DEMO-02', departamento: company.department, municipio: company.municipio, distrito: company.distrito, complemento: company.address, telefono: company.phone }) }, account.cookie)
  const branch = branches.find((item) => item.codMh === 'S002')
  if (!branch) throw new Error(`No se pudo recuperar la sucursal demo de ${company.company}`)
  await request('/api/v1/puntos-venta', { method: 'POST', body: JSON.stringify({ establecimientoId: branch.id, nombre: 'Caja principal', codMh: 'P002', codInterno: 'CAJA-02' }) }, account.cookie)
  const customers: Array<{ id: string }> = []
  for (const customer of company.customers) customers.push(await request<{ id: string }>('/api/v1/clientes', { method: 'POST', body: JSON.stringify({ tipoDocumento: '36', numDocumento: customer.document, nrc: '1234567', nombre: customer.name, nombreComercial: customer.name.split(',')[0], codActividad: '46900', descActividad: 'Comercio al por mayor', departamento: company.department, municipio: company.municipio, distrito: company.distrito, complemento: 'Dirección de demostración', telefono: '22223333', correo: customer.email }) }, account.cookie))
  for (const product of company.products) await request('/api/v1/productos', { method: 'POST', body: JSON.stringify({ codigo: product.code, descripcion: product.description, precioUnitario: product.price, tipoItem: product.type, uniMedida: 59, tipoVenta: 'gravada' }) }, account.cookie)
  for (let index = 0; index < 2; index++) await request('/api/v1/dte', { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ tipoDte: '01', clienteId: customers[index % customers.length].id, datos: { items: [{ descripcion: company.products[index].description, cantidad: index + 1, precioUni: company.products[index].price }] } }) }, account.cookie)
  console.log(JSON.stringify({ company: company.company, email: company.email, organizationId: account.organizationId }))
}

const health = await request<{ ok: boolean }>('/api/health')
if (!health.ok) throw new Error('El Worker no respondió correctamente')
for (const company of companies) await seedCompany(company)
console.log(`Seed demo completado: ${companies.length} empresas. Contraseña: ${PASSWORD}`)
