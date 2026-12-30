// Mide cuánto tarda cada consulta con 15 jugadores: node pruebas/medir.mjs
import { abrirBase } from '../servidor/base.mjs'
let t = performance.now(); const paso = n => { console.log(n, Math.round(performance.now() - t), 'ms'); t = performance.now() }
const b = await abrirBase(); paso('abrir')
const turnos = [{ figura: 'v', variantes: [0,1,2,3,4].map(c => [0,1,2,3,4].map(f => f*5+c)), premio: 5 }, { figura: 'l', variantes: [[...Array(25).keys()]], premio: 5 }]
const s = await b.llamar('bingo_crear', { datos: { nombre: 'x', maximo: 15, turnos } }), js = []
for (let i = 0; i < 15; i++) js.push((await b.llamar('bingo_unirse', { codigo: s.codigo, nombre: 'J' + i, avatar: 'zorro' })).clave)
paso('15 registros')
await b.llamar('bingo_admin', { ...s, accion: 'iniciar', datos: { autorizar: true } }); paso('iniciar')
await b.db.query("update bingo.salas set cuenta=0"); await b.llamar('bingo_admin', { ...s, accion: 'comenzar' })
await b.llamar('bingo_admin', { ...s, accion: 'extraer', datos: { esperado: 0 } }); paso('extraer')
let e; for (const c of js) e = await b.llamar('bingo_estado', { codigo: s.codigo, clave: c }); paso('15 estados completos')
for (let i = 0; i < 150; i++) await b.llamar('bingo_estado', { codigo: s.codigo, clave: js[14], firma: e.firma }); paso('150 estados sin cambios')
console.log('bytes', JSON.stringify(e).length)
