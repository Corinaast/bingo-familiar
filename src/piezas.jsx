import { useEffect, useRef, useState } from 'react'
import { ANIMALES, avance, guiaDe, letra, premioDe, sonido } from './juego.js'

export const Img = ({ n, t = 40, alt = '', className }) =>
  <img src={`./img/${n}.webp`} width={t} height={t} alt={alt} className={className} draggable={false} />

export const Logo = () => (
  <h1 className="logo"><Img n="corona" t={44} className="logo-corona" /><span>Bingo</span><small>Familiar Online</small></h1>
)

export const Avatar = ({ a, t = 56, off }) =>
  <span className={'avatar' + (off ? ' off' : '')} style={{ width: t, height: t }}><Img n={a} t={Math.round(t * .8)} alt={ANIMALES[a]} /></span>

export const Bola = ({ n, t = 34, className = '' }) =>
  <span className={`bola c-${letra(n)} ${className}`} style={{ width: t, height: t, fontSize: t * .4 }}><b>{t >= 60 && <i>{letra(n)}</i>}{n}</b></span>

export function Patron({ casillas = [], alTocar, t = 150 }) {
  const Celda = alTocar ? 'button' : 'span'
  return (
    <div className="patron" style={{ width: t }} aria-hidden={!alTocar || undefined}>
      {[...Array(25).keys()].map(i => (
        <Celda key={i} type={alTocar ? 'button' : undefined} className={casillas.includes(i) ? 'si' : ''}
          aria-label={alTocar ? `Fila ${Math.floor(i / 5) + 1}, columna ${i % 5 + 1}` : undefined}
          aria-pressed={alTocar ? casillas.includes(i) : undefined}
          onClick={alTocar && (() => alTocar(i))}>{i === 12 ? '★' : ''}</Celda>
      ))}
    </div>
  )
}

// Para "cualquier fila" y parecidas, recorre los ejemplos uno por uno.
export function PatronVivo({ variantes, t }) {
  const [k, setK] = useState(0)
  useEffect(() => {
    if (variantes.length < 2) return
    const r = setInterval(() => setK(x => x + 1), 900)
    return () => clearInterval(r)
  }, [variantes.length])
  return <Patron casillas={variantes[k % variantes.length]} t={t} />
}

export function Carton({ nums, marcadas, turno, bolas, alTocar, chico }) {
  const a = turno && avance(nums, turno.variantes, bolas)
  const meta = a && (turno.variantes.length === 1 || a.hechas > 0) ? a.casillas : []
  return (
    <div className={'carton' + (chico ? ' chico' : '')}>
      {'BINGO'.split('').map(l => <span key={l} className={`cab c-${l}`}>{l}</span>)}
      {nums.map((n, i) => {
        const si = i === 12 || marcadas.includes(n)
        const clase = `celda${si ? ' si' : ''}${meta.includes(i) ? ' meta' : ''}`
        return alTocar && i !== 12
          ? <button key={i} className={clase} aria-pressed={si} onClick={() => alTocar(n)}>{n}</button>
          : <span key={i} className={clase}>{i === 12 ? '★' : n}</span>
      })}
    </div>
  )
}

const COLORES = ['#3b82f6', '#f97316', '#a855f7', '#22c55e', '#eab308']

// Tómbola con bolitas que rebotan; se aceleran mientras sale el número.
export function Tombola({ girando, t = 120 }) {
  const ref = useRef(), rapido = useRef(girando)
  rapido.current = girando
  useEffect(() => { if (girando) sonido.giro() }, [girando])
  useEffect(() => {
    const c = ref.current, g = c.getContext('2d'), d = Math.min(devicePixelRatio || 1, 2), R = t / 2, r = t * .075
    c.width = c.height = t * d; g.scale(d, d)
    const bs = Array.from({ length: 20 }, (_, i) => ({ x: R + (Math.random() - .5) * R, y: R + Math.random() * R * .5, vx: 0, vy: 0, c: COLORES[i % 5] }))
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches
    let id
    const cuadro = () => {
      const v = rapido.current && !quieto
      for (const b of bs) {
        b.vy += .12
        if (v) { b.vx += (Math.random() - .5) * 2.4; b.vy += (Math.random() - .62) * 2.6 }
        b.vx *= .985; b.vy *= .985
        const m = v ? 5 : 2.4, s = Math.hypot(b.vx, b.vy)
        if (s > m) { b.vx *= m / s; b.vy *= m / s }
        b.x += b.vx; b.y += b.vy
      }
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i], b = bs[j], dx = b.x - a.x, dy = b.y - a.y, q = Math.hypot(dx, dy) || 1, s = 2 * r - q
        if (s > 0) {
          const nx = dx / q, ny = dy / q
          a.x -= nx * s / 2; a.y -= ny * s / 2; b.x += nx * s / 2; b.y += ny * s / 2
          const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
          if (p > 0) { a.vx -= p * nx * .8; a.vy -= p * ny * .8; b.vx += p * nx * .8; b.vy += p * ny * .8 }
        }
      }
      for (const b of bs) {
        const dx = b.x - R, dy = b.y - R, q = Math.hypot(dx, dy), lim = R - r - 3
        if (q > lim) {
          const nx = dx / q, ny = dy / q, p = b.vx * nx + b.vy * ny
          b.x = R + nx * lim; b.y = R + ny * lim
          if (p > 0) { b.vx -= 1.7 * p * nx; b.vy -= 1.7 * p * ny }
        }
      }
      g.clearRect(0, 0, t, t)
      for (const b of bs) {
        const s = g.createRadialGradient(b.x - r * .35, b.y - r * .4, r * .1, b.x, b.y, r)
        s.addColorStop(0, '#fff'); s.addColorStop(.35, b.c); s.addColorStop(1, '#1a0b3a')
        g.fillStyle = s; g.beginPath(); g.arc(b.x, b.y, r, 0, 7); g.fill()
      }
      id = requestAnimationFrame(cuadro)
    }
    cuadro()
    return () => cancelAnimationFrame(id)
  }, [t])
  return <div className={'tombola' + (girando ? ' gira' : '')} style={{ width: t, height: t }}><canvas ref={ref} style={{ width: t, height: t }} /></div>
}

export function Escenario({ bolas, girando, t = 116 }) {
  const ultima = bolas.at(-1), antes = useRef(bolas.length)
  useEffect(() => {
    if (bolas.length === antes.current + 1) sonido.bola(ultima)
    antes.current = bolas.length
  }, [bolas.length, ultima])
  return (
    <section className="escenario" aria-live="polite">
      <Tombola girando={girando} t={t} />
      <div className="salida">
        <div className="actual">
          {girando ? <span className="misterio">?</span>
            : ultima ? <Bola key={bolas.length} n={ultima} t={92} className="sale" /> : <span className="misterio">★</span>}
        </div>
        <div className="previas">{bolas.slice(-6, -1).reverse().map(n => <Bola key={n} n={n} t={28} />)}</div>
        <small>{girando ? 'Girando…' : `${bolas.length} de 75 bolas`}</small>
      </div>
    </section>
  )
}

export const Objetivo = ({ turno, total }) => (
  <div className="objetivo">
    <PatronVivo variantes={turno.variantes} t={46} />
    <div><small>Turno {turno.orden} de {total}</small><b>{turno.figura_nombre}</b></div>
    <span className="premio-chip"><Img n="trofeo" t={22} />{premioDe(turno)}</span>
  </div>
)

export function Ranking({ e, miCarton, max = 99 }) {
  if (!e.ranking.length) return null
  return (
    <section className="tarjeta ranking">
      <h2><Img n="trofeo" t={26} />¿Quién está más cerca?</h2>
      <ol>
        {e.ranking.slice(0, max).map((r, i) => {
          const f = r.total - r.hechas
          return (
            <li key={r.id} className={r.id === miCarton ? 'yo' : ''}>
              <span className="pos">{i + 1}</span><Avatar a={r.avatar} t={38} />
              <div className="linea"><b>{r.nombre}</b>
                <span className="barra"><i style={{ width: `${r.hechas / r.total * 100}%` }} className={f <= 1 ? 'casi' : ''} /></span></div>
              <span className={'faltan' + (f <= 1 ? ' casi' : '')}>{f === 0 ? '¡Bingo!' : f === 1 ? 'Falta 1' : `Faltan ${f}`}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export function Cuenta({ e }) {
  const calcular = () => Math.ceil((Date.parse(e.sala.inicia_en) - Date.now() - e.desfase) / 1000)
  const [s, setS] = useState(calcular)
  useEffect(() => {
    const t = setInterval(() => setS(calcular()), 200)
    return () => clearInterval(t)
  }, [e.sala.inicia_en])
  useEffect(() => { if (s > 0) sonido.tic() }, [s])
  if (e.sala.fase !== 'jugando' || !(s > 0)) return null
  return <div className="velo cuenta"><p>¡Prepárate!</p><strong key={s}>{s}</strong></div>
}

export function Confeti() {
  const ref = useRef()
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const c = ref.current, g = c.getContext('2d')
    c.width = innerWidth; c.height = innerHeight
    const ps = Array.from({ length: 110 }, () => ({ x: Math.random() * c.width, y: -Math.random() * c.height, v: 1.5 + Math.random() * 3, a: Math.random() * 6, w: 5 + Math.random() * 6, c: ['#facc15', '#ec4899', '#a855f7', '#38bdf8', '#4ade80'][Math.floor(Math.random() * 5)] }))
    let id
    const cuadro = () => {
      g.clearRect(0, 0, c.width, c.height)
      for (const p of ps) {
        p.y += p.v; p.a += .05; p.x += Math.sin(p.a) * .8
        if (p.y > c.height + 10) p.y = -10
        g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.w / 4, p.w, p.w / 2); g.restore()
      }
      id = requestAnimationFrame(cuadro)
    }
    cuadro()
    return () => cancelAnimationFrame(id)
  }, [])
  return <canvas ref={ref} className="confeti" />
}

export const Presentacion = ({ e, children }) => {
  const t = e.turnos[e.sala.turno - 1]
  const tam = e.sala.modo === 'equipos' && e.sala.reparto === 'dividir' && Number(t.premio) > 0
  return (
    <main className="reto">
      <h1>{t.orden === 1 ? '¡Comienza el turno 1!' : `¡Prepárate para el turno ${t.orden}!`}</h1>
      <p className="premio-grande"><Img n="trofeo" t={44} /><span>Premio: <b>{premioDe(t)}</b></span></p>
      <div className="ficha">
        <small>{t.nombre !== `Turno ${t.orden}` ? t.nombre : 'Figura a completar'}</small>
        <h2>{t.figura_nombre}</h2>
        <PatronVivo variantes={t.variantes} t={190} />
        <p>{guiaDe(t)}</p>
      </div>
      <p className="nota">
        {t.modalidad === 'nueva' ? 'Cartón nuevo y números desde cero.' : 'Sigues con tu cartón y los números que ya salieron.'}
        {t.max_ganadores > 1 && ` Habrá ${t.max_ganadores} ganadores y se reparten el premio.`}
        {tam && ' El premio se divide en partes iguales entre los integrantes del equipo.'}
      </p>
      {children}
    </main>
  )
}

export const ganadoresDe = (e, orden) => e.ganadores.filter(g => g.orden === orden && g.estado === 'confirmado')

export function parte(e, g) {
  if (!Number(g.monto) || !g.integrantes.length || e.sala.reparto !== 'dividir') return null
  return Math.floor(Number(g.monto) * 100 / g.integrantes.length) / 100
}
