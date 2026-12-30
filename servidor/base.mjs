import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'

const FUNCIONES = {
  bingo_crear: ['datos'],
  bingo_unirse: ['codigo', 'nombre', 'avatar'],
  bingo_jugador: ['codigo', 'clave', 'accion', 'datos'],
  bingo_admin: ['codigo', 'clave', 'accion', 'datos'],
  bingo_estado: ['codigo', 'clave', 'firma'],
}

export async function abrirBase(carpeta) {
  const db = new PGlite(carpeta)
  await db.exec(await readFile(new URL('../supabase/esquema.sql', import.meta.url), 'utf8'))
  return {
    db,
    async llamar(funcion, args = {}) {
      const nombres = Object.hasOwn(FUNCIONES, funcion) && FUNCIONES[funcion]
      if (!nombres) throw new Error('Función desconocida')
      const usados = nombres.filter(n => args[n] !== undefined)
      const lista = usados.map((n, i) => `${n} => $${i + 1}${n === 'datos' ? '::jsonb' : '::text'}`).join(', ')
      const { rows } = await db.query(`select public.${funcion}(${lista}) r`, usados.map(n => args[n]))
      return rows[0].r
    },
  }
}
