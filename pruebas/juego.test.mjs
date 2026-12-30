import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { abrirBase } from '../servidor/base.mjs'

let b
before(async () => { b = await abrirBase() })

const ESQ = [[0, 4, 20, 24]], LLENA = [[...Array(25).keys()]]
const BORDES = [[0, 1, 2, 3, 4, 5, 9, 10, 14, 15, 19, 20, 21, 22, 23, 24]]
const turno = (figura, variantes, premio, extra = {}) => ({ figura, figura_nombre: figura, variantes, premio, ...extra })
const cfg = x => ({ nombre: 'Prueba', maximo: 15, aporte: 1, modo: 'individual', tam_equipo: 3, reparto: 'dividir', cuenta: 0, permitir_tarde: false, ...x })

async function sala(n, turnos) {
  const s = await b.llamar('bingo_crear', { datos: { nombre: 'Prueba', maximo: 15, aporte: 1, turnos } })
  const js = []
  for (let i = 0; i < n; i++) js.push((await b.llamar('bingo_unirse', { codigo: s.codigo, nombre: 'J' + i, avatar: 'zorro' })).clave)
  const admin = (accion, datos = {}) => b.llamar('bingo_admin', { ...s, accion, datos })
  const jug = (i, accion, datos = {}) => b.llamar('bingo_jugador', { codigo: s.codigo, clave: js[i], accion, datos })
  const ver = (clave = s.clave) => b.llamar('bingo_estado', { codigo: s.codigo, clave })
  const hastaBingo = async () => {
    let e = await ver()
    while (e.sala.fase === 'jugando') { await admin('extraer', { esperado: e.bolas.length }); e = await ver() }
    return e
  }
  return { ...s, js, admin, jug, ver, hastaBingo }
}
const jugar = async s => {
  await s.admin('config', cfg({})); await s.admin('pago_todos')
  await s.admin('iniciar', { autorizar: true }); await s.admin('comenzar')
}

test('partida completa de 15 personas con dos turnos', async () => {
  const s = await sala(15, [turno('esquinas', ESQ, 5), turno('llena', LLENA, 10)])
  await assert.rejects(b.llamar('bingo_unirse', { codigo: s.codigo, nombre: 'Extra', avatar: 'zorro' }), /llena/)
  await assert.rejects(s.admin('iniciar'), /CONFIRMAR\|Falta el aporte de 15/)
  await jugar(s)
  await assert.rejects(b.llamar('bingo_unirse', { codigo: s.codigo, nombre: 'Tarde', avatar: 'zorro' }), /ya empezó/)
  const cartones = []
  for (const c of s.js) cartones.push((await s.ver(c)).carton.nums)
  assert.equal(new Set(cartones.map(String)).size, 15)
  for (const n of cartones) {
    n.forEach((v, i) => i === 12 ? assert.equal(v, 0) : assert.ok(v > (i % 5) * 15 && v <= (i % 5) * 15 + 15))
    assert.equal(new Set(n).size, 25)
  }
  let e = await s.hastaBingo()
  assert.equal(e.sala.fase, 'verificando')
  for (const g of e.ganadores) for (const i of ESQ[0]) assert.ok(e.bolas.includes(g.nums[i]))
  // Nadie pudo haber completado antes de la última bola.
  for (const n of cartones) assert.ok(!ESQ[0].every(i => e.bolas.slice(0, -1).includes(n[i])))
  await s.admin('confirmar')
  e = await s.ver()
  const total = e.ganadores.filter(g => g.estado === 'confirmado').reduce((a, g) => a + Number(g.monto), 0)
  assert.ok(total <= 5 && total > 4.85)
  await s.admin('siguiente', { turno: 1 })
  await s.admin('siguiente', { turno: 1 }) // doble toque: no salta otro turno
  e = await s.ver()
  assert.deepEqual([e.sala.turno, e.sala.fase, e.bolas.length, e.sala.ronda], [2, 'presentacion', 0, 2])
  await s.admin('comenzar')
  e = await s.hastaBingo()
  assert.equal(new Set(e.bolas).size, e.bolas.length)
  assert.ok(e.bolas.length >= 24)
  await s.admin('confirmar'); await s.admin('siguiente', { turno: 2 })
  assert.equal((await s.ver()).sala.fase, 'fin')
  await s.admin('reiniciar')
  e = await s.ver()
  assert.equal(e.sala.fase, 'lobby'); assert.equal(e.jugadores.length, 15)
  assert.equal(e.historial[0].recaudado, 15); assert.equal(e.historial[0].turnos.length, 2)
  await jugar(s)
  assert.equal((await s.ver()).bolas.length, 0)
})

test('premios sucesivos conservan números y cartones', async () => {
  const s = await sala(6, [turno('bordes', BORDES, 2), turno('llena', LLENA, 4, { modalidad: 'continua' })])
  await jugar(s)
  const e1 = await s.hastaBingo(), c1 = (await s.ver(s.js[0])).carton
  await s.admin('confirmar'); await s.admin('siguiente', { turno: 1 })
  assert.deepEqual((await s.ver()).bolas, e1.bolas)
  assert.deepEqual((await s.ver(s.js[0])).carton, c1)
  await s.admin('comenzar')
  assert.equal((await s.hastaBingo()).sala.fase, 'verificando')
})

test('equipos: cartón compartido y desiguales solo con permiso', async () => {
  const s = await sala(8, [turno('llena', LLENA, 6)])
  await s.admin('config', cfg({ modo: 'equipos' })); await s.admin('pago_todos')
  await assert.rejects(s.admin('iniciar'), /sin equipo/)
  await s.admin('equipos_auto', { tam: 3 })
  let e = await s.ver()
  assert.deepEqual(e.equipos.map(q => e.jugadores.filter(j => j.equipo_id === q.id).length).sort(), [2, 3, 3])
  await assert.rejects(s.admin('iniciar'), /CONFIRMAR\|Los equipos no tienen/)
  await s.admin('iniciar', { autorizar: true }); await s.admin('comenzar')
  const est = []
  for (const c of s.js) est.push(await s.ver(c))
  assert.equal(new Set(est.map(x => String(x.carton.nums))).size, 3)
  for (const x of est) assert.deepEqual(x.carton, est.find(y => y.yo.equipo_id === x.yo.equipo_id).carton)
  let quien = -1, bola
  while (quien < 0) {
    e = await s.ver()
    bola = (await s.admin('extraer', { esperado: e.bolas.length })).numero
    quien = est.findIndex(x => x.carton.nums.includes(bola))
  }
  await s.jug(quien, 'marcar', { numero: bola })
  const socio = est.findIndex((x, i) => i !== quien && x.yo.equipo_id === est[quien].yo.equipo_id)
  assert.deepEqual((await s.ver(s.js[socio])).carton.marcas, [bola])
  e = await s.hastaBingo()
  assert.ok(e.ganadores[0].integrantes.length >= 2)
})

// Empate forzado: J0, J1 y J2 comparten esquinas; J3 no puede ganar.
async function empate(regla) {
  const s = await sala(4, [turno('esquinas', ESQ, 10, { empate: regla })])
  await jugar(s)
  const { rows } = await b.db.query(`select c.id, j.nombre, c.nums from bingo.cartones c join bingo.jugadores j on j.id=c.jugador_id
    join bingo.salas s on s.id=c.sala_id where s.codigo=$1 order by j.nombre`, [s.codigo])
  for (const r of rows.slice(1)) {
    const n = [...r.nums]
    for (const i of ESQ[0]) n[i] = r.nombre === 'J3' ? 0 : rows[0].nums[i]
    await b.db.query('update bingo.cartones set nums=$1::int[] where id=$2', [`{${n}}`, r.id])
  }
  await s.hastaBingo()
  return s
}
const nombres = (e, estado) => e.ganadores.filter(g => g.estado === estado).map(g => g.nombre).sort()

test('empate: dividir', async () => {
  const s = await empate('dividir'); await s.admin('confirmar')
  const e = await s.ver()
  assert.deepEqual(nombres(e, 'confirmado'), ['J0', 'J1', 'J2'])
  assert.equal(Number(e.ganadores[0].monto), 3.33)
})
test('empate: primero en cantar', async () => {
  const s = await empate('primero')
  await assert.rejects(s.admin('confirmar'), /CONFIRMAR\|Hay empate/)
  assert.equal((await s.jug(3, 'bingo')).ok, false)
  await s.jug(2, 'bingo'); await s.jug(0, 'bingo'); await s.admin('confirmar')
  const e = await s.ver()
  assert.deepEqual(nombres(e, 'confirmado'), ['J2'])
  assert.deepEqual(nombres(e, 'descartado'), ['J0', 'J1'])
})
test('empate: bola mayor', async () => {
  const s = await empate('bola'); await s.admin('confirmar')
  const g = (await s.ver()).ganadores, gana = g.filter(x => x.estado === 'confirmado')
  assert.equal(gana.length, 1); assert.equal(g.length, 3)
  assert.equal(gana[0].bola_desempate, Math.max(...g.map(x => x.bola_desempate)))
})
test('varios ganadores: el turno sigue hasta completar los lugares', async () => {
  const s = await sala(5, [turno('esquinas', ESQ, 9, { max_ganadores: 3 })])
  await jugar(s)
  for (let i = 0; i < 3 && (await s.hastaBingo()).sala.fase === 'verificando'; i++) await s.admin('confirmar')
  const e = await s.ver()
  assert.equal(e.sala.fase, 'ganador'); assert.ok(nombres(e, 'confirmado').length >= 3)
})

test('trampas y permisos', async () => {
  const s = await sala(2, [turno('llena', LLENA, 2)])
  await assert.rejects(b.llamar('bingo_admin', { codigo: s.codigo, clave: s.js[0], accion: 'iniciar' }), /Solo la coordinadora/)
  await assert.rejects(b.llamar('bingo_jugador', { codigo: s.codigo, clave: s.clave, accion: 'listo' }), /registro/)
  await assert.rejects(b.llamar('bingo_unirse', { codigo: s.codigo, nombre: ' j0 ', avatar: 'zorro' }), /Ya hay alguien/)
  await jugar(s)
  const c = (await s.ver(s.js[0])).carton.nums
  await assert.rejects(s.jug(0, 'marcar', { numero: c[0] }), /no ha salido/)
  await assert.rejects(s.jug(0, 'avatar', { avatar: 'gato' }), /sala de espera/)
  assert.deepEqual(await s.jug(0, 'bingo'), { ok: false, faltan: 24 })
  await s.admin('extraer', { esperado: 0 })
  assert.equal((await s.admin('extraer', { esperado: 0 })).repetido, true)
  assert.equal((await s.ver()).bolas.length, 1)
  const publico = await b.llamar('bingo_estado', { codigo: s.codigo })
  assert.ok(publico.visitante && !publico.jugadores)
  const e = await s.ver(s.js[0])
  assert.ok(e.jugadores.every(j => !('pagado' in j)) && !e.bitacora && !JSON.stringify(e).includes('clave'))
  assert.deepEqual(await b.llamar('bingo_estado', { codigo: s.codigo, clave: s.js[0], firma: e.firma }), { igual: true })
  const r = await s.admin('reingreso', { jugador: e.yo.id })
  assert.deepEqual((await s.ver(r.clave)).carton.nums, c)
  await s.admin('pausar')
  await assert.rejects(s.admin('extraer', { esperado: 1 }), /no está en marcha/)
})

test('el rol público no puede leer ni escribir tablas', async () => {
  await b.db.exec('create role anon; create role authenticated;')
  await b.db.exec(readFileSync(new URL('../supabase/esquema.sql', import.meta.url), 'utf8')) // se puede repetir
  await b.db.exec('set role anon')
  try {
    await assert.rejects(b.db.query('select * from bingo.salas'), /permission denied/)
    await assert.rejects(b.db.query("select bingo.huella('x')"), /permission denied/)
    const s = await b.llamar('bingo_crear', { datos: { nombre: 'Anon', turnos: [turno('esquinas', ESQ, 1)] } })
    assert.match(s.codigo, /^[A-Z2-9]{6}$/)
  } finally { await b.db.exec('reset role') }
})
