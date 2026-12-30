// Casillas numeradas 0-24, de izquierda a derecha y de arriba abajo. La 12 es la estrella gratis.
const dibujo = (...filas) => filas.join('').split('').flatMap((c, i) => (c === 'x' ? [i] : []))
const cinco = [0, 1, 2, 3, 4]

export const FIGURAS = [
  { id: 'esquinas', nombre: 'Cuatro esquinas', guia: 'Completa las 4 esquinas de tu cartón.', variantes: [[0, 4, 20, 24]] },
  { id: 'horizontal', nombre: 'Línea horizontal', guia: 'Completa cualquier fila, de izquierda a derecha.', variantes: cinco.map(f => cinco.map(c => f * 5 + c)) },
  { id: 'vertical', nombre: 'Línea vertical', guia: 'Completa cualquier columna, de arriba abajo.', variantes: cinco.map(c => cinco.map(f => f * 5 + c)) },
  { id: 'diagonal', nombre: 'Diagonal', guia: 'Completa cualquiera de las dos diagonales.', variantes: [[0, 6, 12, 18, 24], [4, 8, 12, 16, 20]] },
  { id: 'equis', nombre: 'La X', guia: 'Completa las dos diagonales.', variantes: [dibujo('x...x', '.x.x.', '..x..', '.x.x.', 'x...x')] },
  { id: 'bordes', nombre: 'Los bordes', guia: 'Completa todo el contorno de tu cartón.', variantes: [dibujo('xxxxx', 'x...x', 'x...x', 'x...x', 'xxxxx')] },
  { id: 'laterales', nombre: 'Dos laterales', guia: 'Completa la primera y la última columna.', variantes: [dibujo('x...x', 'x...x', 'x...x', 'x...x', 'x...x')] },
  { id: 'cruz', nombre: 'La cruz', guia: 'Completa la fila y la columna del centro.', variantes: [dibujo('..x..', '..x..', 'xxxxx', '..x..', '..x..')] },
  { id: 'te', nombre: 'La T', guia: 'Completa la fila de arriba y la columna del centro.', variantes: [dibujo('xxxxx', '..x..', '..x..', '..x..', '..x..')] },
  { id: 'ele', nombre: 'La L', guia: 'Completa la primera columna y la fila de abajo.', variantes: [dibujo('x....', 'x....', 'x....', 'x....', 'xxxxx')] },
  { id: 'u', nombre: 'La U', guia: 'Completa los dos lados y la fila de abajo.', variantes: [dibujo('x...x', 'x...x', 'x...x', 'x...x', 'xxxxx')] },
  { id: 'cuadro', nombre: 'Cuadro interior', guia: 'Completa el cuadro que rodea la estrella.', variantes: [dibujo('.....', '.xxx.', '.x.x.', '.xxx.', '.....')] },
  { id: 'escalera', nombre: 'La escalera', guia: 'Completa la escalera de arriba a abajo.', variantes: [dibujo('x....', 'xx...', '.xx..', '..xx.', '...xx')] },
  { id: 'corazon', nombre: 'El corazón', guia: 'Completa el corazón.', variantes: [dibujo('.x.x.', 'x.x.x', 'x...x', '.x.x.', '..x..')] },
  { id: 'llena', nombre: 'Tabla llena', guia: 'Completa todas las casillas del cartón.', variantes: [[...Array(25).keys()]] },
]
export const guiaDe = t => FIGURAS.find(f => f.id === t.figura)?.guia || 'Completa todas las casillas resaltadas.'

export const ANIMALES = {
  zorro: 'Zorro', panda: 'Panda', conejo: 'Conejo', tigre: 'Tigre', gato: 'Gato', perro: 'Perro', rana: 'Rana', buho: 'Búho',
  leon: 'León', oso: 'Oso', koala: 'Koala', pinguino: 'Pingüino', mapache: 'Mapache', ciervo: 'Ciervo', ardilla: 'Ardilla',
  dragon: 'Dragón', unicornio: 'Unicornio', mono: 'Mono', cerdito: 'Cerdito', raton: 'Ratón', lobo: 'Lobo', pollito: 'Pollito',
  tortuga: 'Tortuga', delfin: 'Delfín',
}
export const alAzar = () => { const k = Object.keys(ANIMALES); return k[Math.floor(Math.random() * k.length)] }

export const letra = n => 'BINGO'[Math.floor((n - 1) / 15)]
export const dinero = v => {
  const n = Number(v) || 0
  return '$' + (Number.isInteger(n) ? n : n.toFixed(2).replace('.', ','))
}
export const premioDe = t => [Number(t.premio) > 0 && dinero(t.premio), t.premio_texto].filter(Boolean).join(' + ') || 'La gloria'
export const REGLAS = { dividir: 'Se divide el premio', primero: 'Gana quien cante primero', bola: 'Gana la bola más alta' }

// Mismo cálculo que hace el servidor, para pintar la variante más cercana.
export function avance(nums, variantes, bolas) {
  const fuera = new Set(bolas)
  let mejor = null
  for (const v of variantes) {
    const c = v.filter(i => i !== 12), hechas = c.filter(i => fuera.has(nums[i])).length
    const r = { casillas: v, hechas, total: c.length, faltan: c.length - hechas }
    if (!mejor || r.faltan < mejor.faltan) mejor = r
  }
  return mejor
}

// ── Sonido: tonos generados en el teléfono y voz del sistema ──
let ctx
export const sonido = {
  activo: localStorage.getItem('bingo.sonido') !== 'no',
  despertar() { try { ctx ||= new AudioContext(); ctx.resume() } catch { /* sin audio */ } },
  cambiar() {
    this.activo = !this.activo
    localStorage.setItem('bingo.sonido', this.activo ? 'si' : 'no')
    if (!this.activo) window.speechSynthesis?.cancel()
    return this.activo
  },
  nota(f, cuando = 0, dura = .12, tipo = 'sine', vol = .16) {
    if (!this.activo || !ctx || ctx.state !== 'running') return
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + cuando
    o.type = tipo; o.frequency.value = f
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dura)
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dura)
  },
  giro() { for (let i = 0; i < 22; i++) this.nota(300 + Math.random() * 500, i * .11, .05, 'triangle', .07) },
  bola(n) {
    this.nota(660, 0, .15); this.nota(990, .1, .3)
    if (!this.activo || !window.speechSynthesis) return
    const u = new SpeechSynthesisUtterance(`${{ B: 'be', I: 'i', N: 'ene', G: 'ge', O: 'o' }[letra(n)]}, ${n}`)
    u.lang = 'es-MX'; u.rate = .95
    speechSynthesis.cancel(); speechSynthesis.speak(u)
  },
  cerca() { this.nota(880, 0, .1, 'square', .05); this.nota(880, .16, .1, 'square', .05) },
  entrar() { this.nota(520, 0, .1); this.nota(780, .08, .16) },
  tic() { this.nota(440, 0, .1, 'square', .05) },
  triunfo() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.nota(f, i * .14, .3, 'triangle', .2)) },
}
addEventListener('pointerdown', () => sonido.despertar())
