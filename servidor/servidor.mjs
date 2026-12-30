import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { abrirBase } from './base.mjs'

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const DIST = join(RAIZ, 'dist')
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml' }

export async function arrancar({ puerto = 4321, datos = join(RAIZ, 'datos') } = {}) {
  const base = await abrirBase(datos)
  const info = { publica: null }

  const servidor = createServer(async (req, res) => {
    const json = (codigo, x) => { res.writeHead(codigo, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(x)) }
    try {
      const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname)
      if (ruta === '/api/config') return json(200, info)
      if (ruta.startsWith('/api/rpc/')) {
        if (req.method !== 'POST') return json(405, { message: 'Usa POST' })
        let cuerpo = ''
        req.setEncoding('utf8')
        for await (const p of req) { cuerpo += p; if (cuerpo.length > 60_000) return json(413, { message: 'Demasiados datos' }) }
        try { return json(200, await base.llamar(ruta.slice(9), JSON.parse(cuerpo || '{}'))) } catch (e) {
          // P0001 = mensajes escritos para la persona; el resto no se muestra.
          if (e.code === 'P0001') return json(400, { message: e.message })
          console.error('Error en', ruta, e.message)
          return json(400, { message: 'No se pudo completar. Revisa los datos' })
        }
      }
      if (ruta === '/config.js') { res.writeHead(200, { 'Content-Type': TIPOS['.js'], 'Cache-Control': 'no-cache' }); return res.end('window.BINGO = {}') }
      const archivo = normalize(join(DIST, ruta === '/' ? 'index.html' : ruta))
      if (!archivo.startsWith(DIST + sep)) return json(404, { message: 'No existe' })
      const datosArchivo = await readFile(archivo)
      res.writeHead(200, { 'Content-Type': TIPOS[extname(archivo)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'Cache-Control': ruta.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : ruta.startsWith('/img/') ? 'public, max-age=86400' : 'no-cache' })
      res.end(datosArchivo)
    } catch { if (!res.headersSent) json(404, { message: 'No existe' }) }
  })
  await new Promise((ok, mal) => servidor.once('error', mal).listen(puerto, '127.0.0.1', ok))
  const cerrar = async () => { servidor.closeAllConnections(); servidor.close(); await base.db.close() }
  return { info, cerrar, puerto }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = await arrancar({ puerto: Number(process.env.PUERTO) || 4321, datos: process.env.DATOS || undefined })
  console.log(`Bingo en http://localhost:${s.puerto}`)
}
