import { useCallback, useEffect, useRef, useState } from 'react'

// Con public/config.js vacío se usa el servidor propio; con datos de Supabase, se usa Supabase.
const cfg = window.BINGO || {}
const remoto = Boolean(cfg.supabaseUrl && cfg.supabaseKey)

export async function rpc(funcion, args) {
  const url = remoto ? `${cfg.supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/${funcion}` : `/api/rpc/${funcion}`
  const headers = { 'Content-Type': 'application/json' }
  if (remoto) headers.apikey = cfg.supabaseKey
  let r
  try {
    r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(args), signal: AbortSignal.timeout(12000) })
  } catch { throw new Error('Sin conexión. Estamos reintentando…') }
  const texto = await r.text()
  let datos
  try { datos = JSON.parse(texto) } catch { throw new Error('El servidor del bingo no responde') }
  if (!r.ok) throw new Error(datos.message || 'No se pudo completar')
  return datos
}

let publica = null
export async function enlaceBase() {
  const propio = location.origin + location.pathname
  if (remoto) return propio
  try { publica = (await (await fetch('/api/config')).json()).publica || publica } catch { /* se usa el último conocido */ }
  return publica ? publica + '/' : propio
}

// ── Accesos guardados en este teléfono ──
const LLAVE = 'bingo.salas'
export const accesos = () => { try { return JSON.parse(localStorage.getItem(LLAVE)) || {} } catch { return {} } }
export function guardarAcceso(codigo, datos) {
  const t = accesos()
  t[codigo] = { ...t[codigo], ...datos, fecha: Date.now() }
  localStorage.setItem(LLAVE, JSON.stringify(t))
}

export const GIRO = 2600

// Mantiene la sala al día. Cuando sale una bola nueva, muestra primero la animación
// y solo después actualiza cartones, avance y ganadores, para no arruinar la sorpresa.
export function useSala(codigo, clave) {
  const [estado, setEstado] = useState(null)
  const [girando, setGirando] = useState(false)
  const [error, setError] = useState(null)
  const m = useRef({ firma: '', visto: null, pendiente: null, reloj: null }).current

  const pedir = useCallback(async () => {
    try {
      const n = await rpc('bingo_estado', { codigo, clave: clave || '', firma: m.firma })
      setError(null)
      if (n.igual) return
      m.firma = n.firma || ''
      n.desfase = n.ahora ? Date.parse(n.ahora) - Date.now() : 0
      const aplicar = x => { m.visto = x; setEstado(x) }
      if (m.reloj) { m.pendiente = n; return }
      const v = m.visto
      const salioBola = v?.bolas && n.bolas && v.sala.ronda === n.sala.ronda && n.bolas.length === v.bolas.length + 1
      if (salioBola && !document.hidden) {
        m.pendiente = n
        setGirando(true)
        m.reloj = setTimeout(() => {
          m.reloj = null
          setGirando(false)
          aplicar(m.pendiente)
        }, GIRO)
      } else aplicar(n)
    } catch (e) { setError(e.message) }
  }, [codigo, clave, m])

  useEffect(() => {
    m.firma = ''; m.visto = null
    let vivo = true, t
    const ciclo = async () => { await pedir(); if (vivo) t = setTimeout(ciclo, 900) }
    ciclo()
    const volver = () => { if (!document.hidden) pedir() }
    document.addEventListener('visibilitychange', volver)
    return () => {
      vivo = false; clearTimeout(t); clearTimeout(m.reloj); m.reloj = null
      document.removeEventListener('visibilitychange', volver)
    }
  }, [pedir, m])

  return { e: estado, girando, error, pedir }
}

// Evita que el teléfono se apague durante el juego.
export function usePantallaEncendida() {
  useEffect(() => {
    let bloqueo
    const pedir = async () => {
      if (!document.hidden) try { bloqueo = await navigator.wakeLock?.request('screen') } catch { /* no disponible */ }
    }
    pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => { document.removeEventListener('visibilitychange', pedir); bloqueo?.release?.() }
  }, [])
}
