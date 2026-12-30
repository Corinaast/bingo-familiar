import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { accesos, enlaceBase, rpc, usePantallaEncendida, useSala } from './api.js'
import { Ventana, useAvisos } from './avisos.jsx'
import { FIGURAS, REGLAS, dinero, premioDe, sonido } from './juego.js'
import { Avatar, Carton, Cuenta, Escenario, Img, Logo, Objetivo, Patron, Presentacion, Ranking, ganadoresDe } from './piezas.jsx'
import { CuadriculaJugadores, EditarEquipo, Equipos, Final, Ganador } from './jugador.jsx'

export const turnoNuevo = (id, premio) => {
  const f = FIGURAS.find(x => x.id === id)
  return { nombre: '', figura: f.id, figura_nombre: f.nombre, variantes: f.variantes, premio, premio_texto: '', modalidad: 'nueva', max_ganadores: 1, empate: 'dividir' }
}
const num = v => Number(String(v).replace(',', '.')) || 0

async function copiar(texto, avisar) {
  try { await navigator.clipboard.writeText(texto); avisar('Enlace copiado') } catch { window.prompt('Copia este enlace:', texto) }
}

export function Admin({ codigo }) {
  const clave = accesos()[codigo]?.admin
  const { e, girando, error, pedir } = useSala(codigo, clave)
  const { intentar } = useAvisos()
  const [tab, setTab] = useState('juego')
  const [ocupado, setOcupado] = useState(false)
  usePantallaEncendida()
  const hacer = async (accion, datos) => {
    setOcupado(true)
    const r = await intentar(d => rpc('bingo_admin', { codigo, clave, accion, datos: d }), datos)
    await pedir(); setOcupado(false)
    return r
  }
  if (!e || !e.admin) return <main className="centro"><Logo /><p>{e ? 'Este dispositivo no tiene el acceso de coordinadora de esta sala.' : error || 'Abriendo tu panel…'}</p><a className="btn suave" href="./">Volver al inicio</a></main>
  const p = { e, hacer, girando, codigo, clave, ocupado }
  const tabs = { juego: 'Juego', gente: 'Participantes', equipos: 'Equipos', turnos: 'Turnos', dinero: 'Dinero', historial: 'Historial' }
  if (e.sala.modo !== 'equipos') delete tabs.equipos
  return (
    <div className="panel">
      <header className="panel-cab"><Img n="corona" t={36} /><div><b>{e.sala.nombre}</b><small>Panel de coordinadora · Sala {e.sala.codigo}</small></div>
        {!['lobby', 'fin'].includes(e.sala.fase) && <button className="btn suave chico" onClick={() => hacer('finalizar')}>Finalizar</button>}</header>
      <nav className="tabs">{Object.entries(tabs).map(([k, n]) => <button key={k} className={k === tab ? 'si' : ''} aria-current={k === tab || undefined} onClick={() => setTab(k)}>{n}</button>)}</nav>
      {error && <div className="sin-red" role="status">{error}</div>}
      {tab === 'juego' && <Juego {...p} irA={setTab} />}
      {tab === 'gente' && <Gente {...p} />}
      {tab === 'equipos' && e.sala.modo === 'equipos' && <GestionEquipos {...p} />}
      {tab === 'turnos' && <Turnos {...p} />}
      {tab === 'dinero' && <Dinero {...p} />}
      {tab === 'historial' && <Historial {...p} />}
      {/* Aviso si alguien completa la figura mientras se mira otra pestaña */}
      {tab !== 'juego' && e.sala.fase === 'verificando' && <button className="btn grande flotante" onClick={() => setTab('juego')}>¡Hay bingo! Ver ahora</button>}
    </div>
  )
}

const Dato = ({ i, v, n }) => <div className="dato"><Img n={i} t={30} /><b>{v}</b><small>{n}</small></div>
const cuentas = e => {
  const pagados = e.jugadores.filter(j => j.pagado).length, ap = Number(e.sala.aporte)
  const asignado = e.turnos.reduce((a, t) => a + Number(t.premio), 0)
  return { pagados, esperado: e.sala.maximo * ap, recaudado: pagados * ap, asignado, resta: pagados * ap - asignado }
}
const Resumen = ({ e }) => (
  <div className="resumen"><Dato i="personas" v={`${e.jugadores.length}/${e.sala.maximo}`} n="Registrados" />
    <Dato i="estrella" v={e.jugadores.filter(j => j.conectado).length} n="Conectados" /><Dato i="moneda" v={dinero(cuentas(e).recaudado)} n="Recaudado" /></div>
)

function Juego({ e, hacer, girando, codigo, clave, ocupado, irA }) {
  const { fase, turno } = e.sala
  const t = e.turnos[turno - 1]
  const [auto, setAuto] = useState(false)
  const [seg, setSeg] = useState(7)
  const siguiente = () => hacer('siguiente', { turno })
  const sacar = () => hacer('extraer', { esperado: e.bolas.length })
  const espera = fase === 'jugando' ? Math.max(0, Date.parse(e.sala.inicia_en) - Date.now() - e.desfase) : 0
  const [, refrescar] = useState(0)
  useEffect(() => { if (espera > 0) { const r = setTimeout(() => refrescar(x => x + 1), espera + 60); return () => clearTimeout(r) } }, [fase, e.sala.inicia_en])
  const sacarRef = useRef(); sacarRef.current = sacar
  useEffect(() => {
    if (!auto || fase !== 'jugando' || girando) return
    const r = setTimeout(() => sacarRef.current(), Math.max(espera, 0) + seg * 1000)
    return () => clearTimeout(r)
  }, [auto, fase, girando, e.bolas.length, seg])

  if (fase === 'lobby') return (
    <main className="contenido">
      <Invitar e={e} codigo={codigo} clave={clave} />
      <Resumen e={e} />
      {e.jugadores.length ? e.sala.modo === 'equipos' && e.equipos.length ? <Equipos e={e} /> : <CuadriculaJugadores e={e} />
        : <p className="vacio">Aún no entra nadie. Comparte el enlace y los verás aparecer aquí.</p>}
      {e.sala.modo === 'equipos' && e.jugadores.length > 1 && <button className="btn suave" onClick={() => irA('equipos')}>Formar equipos</button>}
      <button className="btn grande fijo" disabled={ocupado} onClick={() => hacer('iniciar')}>Continuar e iniciar partida</button>
    </main>
  )
  if (fase === 'presentacion') return (
    <Presentacion e={e}>
      <p className="nota">{e.jugadores.filter(j => j.listo).length} de {e.jugadores.length} preparados</p>
      <button className="btn grande" disabled={ocupado} onClick={() => hacer('comenzar')}>Comenzar bingo</button>
      <button className="btn suave" disabled={ocupado} onClick={siguiente}>Saltar este turno</button>
    </Presentacion>
  )
  const hay = e.turnos.length > turno
  if (fase === 'ganador') return <Ganador e={e}><button className="btn grande" disabled={ocupado} onClick={siguiente}>{hay ? `Continuar al turno ${turno + 1}` : 'Ver resultados finales'}</button></Ganador>
  if (fase === 'fin') return <Final e={e}><button className="btn grande" disabled={ocupado} onClick={() => hacer('reiniciar')}>Otra partida con los mismos</button></Final>

  const pend = e.ganadores.filter(g => g.turno_id === t.id && g.estado === 'pendiente')
  return (
    <main className="contenido">
      <Escenario bolas={e.bolas} girando={girando} t={130} />
      <Objetivo turno={t} total={e.turnos.length} />
      {fase === 'verificando' ? <Verificar {...{ e, t, pend, hacer, ocupado }} /> : <>
        {fase === 'pausa' ? <button className="btn grande" onClick={() => hacer('reanudar')}>Reanudar</button>
          : <button className="btn grande sacar" disabled={ocupado || girando || espera > 0} onClick={sacar}><Img n="bola" t={30} />{girando ? 'Girando…' : 'Extraer número'}</button>}
        <div className="fila">
          {fase === 'jugando' && <button className="btn suave" onClick={() => { setAuto(false); hacer('pausar') }}>Pausar</button>}
          <button className="btn suave" onClick={siguiente}>Saltar turno</button>
        </div>
        <label className="auto"><input type="checkbox" checked={auto} onChange={x => setAuto(x.target.checked)} />Sacar números solo, cada
          <select value={seg} onChange={x => setSeg(+x.target.value)}>{[4, 7, 10, 15].map(s => <option key={s} value={s}>{s} s</option>)}</select></label>
      </>}
      <Ranking e={e} />
      <section className="tarjeta"><h2><Img n="bola" t={26} />Tablero: faltan {75 - e.bolas.length}</h2>
        <div className="tablero">{'BINGO'.split('').map((l, f) => <div key={l}><b className={`c-${l}`}>{l}</b>{[...Array(15).keys()].map(i => { const n = f * 15 + i + 1; return <span key={n} className={e.bolas.includes(n) ? `c-${l}` : ''}>{n}</span> })}</div>)}</div></section>
      <Cuenta e={e} />
    </main>
  )
}

function Verificar({ e, t, pend, hacer, ocupado }) {
  useEffect(() => { sonido.triunfo() }, [])
  const lugares = t.max_ganadores - ganadoresDe(e, t.orden).length
  return (
    <section className="tarjeta verificar">
      <h2><Img n="confeti" t={30} />{pend.length > 1 ? `¡${pend.length} completaron la figura!` : '¡Tenemos bingo!'}</h2>
      {pend.length > lugares && <p className="nota">Empate. Regla de este turno: <b>{REGLAS[t.empate].toLowerCase()}</b>.</p>}
      <div className="candidatos">{pend.map(g => (
        <article key={g.id}><header><Avatar a={g.avatar} t={44} /><div><b>{g.nombre}</b><small>{g.cantado ? `Cantó a las ${new Date(g.cantado).toLocaleTimeString('es-EC')}` : 'Aún no presiona ¡BINGO!'}</small></div></header>
          <Carton chico nums={g.nums} marcadas={e.bolas} turno={t} bolas={e.bolas} /></article>))}</div>
      <p className="nota">El servidor ya comprobó estos cartones con los números que salieron.</p>
      <button className="btn grande" disabled={ocupado} onClick={() => hacer('confirmar')}>{pend.length > 1 ? 'Confirmar resultado' : 'Confirmar ganador'}</button>
    </section>
  )
}

function Invitar({ e, codigo, clave }) {
  const [base, setBase] = useState('')
  const [qr, setQr] = useState('')
  const { avisar } = useAvisos()
  useEffect(() => { let v = true; const f = async () => { const b = await enlaceBase(); if (v) setBase(b) }; f(); const r = setInterval(f, 5000); return () => { v = false; clearInterval(r) } }, [])
  const url = base && `${base}?sala=${codigo}`
  useEffect(() => { if (url) QRCode.toDataURL(url, { margin: 1, width: 320 }).then(setQr) }, [url])
  const local = /\/\/(localhost|127\.)/.test(base)
  const msj = `🎉 ¡${e.sala.nombre}! 🎉\nEntra, escribe tu nombre y elige tu animalito:\n${url}\n${Number(e.sala.aporte) > 0 ? `Aporte: ${dinero(e.sala.aporte)}\n` : ''}Código de sala: ${codigo}`
  return (
    <section className="tarjeta invitar">
      {qr && !local && <img src={qr} alt="Código QR para entrar a la sala" width="132" height="132" />}
      <div>
        <h2>Invita a tu familia</h2>
        {local ? <p className="nota">Preparando el enlace público… Si no aparece, abre el bingo con «iniciar.bat» y revisa tu internet.</p> : <>
          <p className="codigo">{codigo}</p>
          <div className="fila"><a className="btn verde" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(msj)}`}>Enviar por WhatsApp</a>
            <button className="btn suave" onClick={() => copiar(url, avisar)}>Copiar enlace</button></div>
          <details><summary>Más opciones</summary><div className="fila"><a className="btn suave chico" target="_blank" rel="noreferrer" href={url}>Jugar yo también</a>
            <button className="btn suave chico" onClick={() => copiar(`${base}?panel=${codigo}#k=${clave}`, avisar)}>Copiar mi panel para otro teléfono</button></div>
            <p className="nota">El enlace del panel da control total. No lo pongas en el grupo.</p></details></>}
      </div>
    </section>
  )
}

function Gente({ e, hacer, codigo }) {
  const { avisar, confirmar } = useAvisos()
  const lobby = e.sala.fase === 'lobby', faltan = e.jugadores.filter(j => !j.pagado).length, cobra = Number(e.sala.aporte) > 0
  return (
    <main className="contenido">
      <Resumen e={e} />
      <section className="tarjeta"><h2>Participantes{cobra && faltan > 0 && <button className="btn suave chico" onClick={() => hacer('pago_todos')}>Todos pagaron</button>}</h2>
        {!e.jugadores.length && <p className="vacio">Todavía no hay nadie registrado.</p>}
        <ul className="gente">{e.jugadores.map(j => (
          <li key={j.id}><Avatar a={j.avatar} t={44} off={!j.conectado} /><div><b>{j.nombre}</b><small>{j.conectado ? 'Conectado' : 'Sin conexión'}</small></div>
            {cobra && <button className={'pago' + (j.pagado ? ' si' : '')} aria-pressed={j.pagado} onClick={() => hacer('pago', { jugador: j.id, valor: !j.pagado })}>{j.pagado ? 'Pagó' : 'Pendiente'}</button>}
            <button className="icono" title="Enlace de reingreso" aria-label={`Enlace de reingreso para ${j.nombre}`} onClick={async () => {
              if (!await confirmar(`Se creará un enlace para que ${j.nombre} vuelva a entrar con su mismo cartón. El teléfono que usaba antes dejará de funcionar.`, 'Crear enlace')) return
              const r = await hacer('reingreso', { jugador: j.id }); if (r) copiar(`${await enlaceBase()}?sala=${codigo}#k=${r.clave}`, avisar)
            }}>🔗</button>
            {lobby && <button className="icono" title="Quitar" aria-label={`Quitar a ${j.nombre}`} onClick={async () => await confirmar(`¿Quitar a ${j.nombre} de la sala?`, 'Quitar') && hacer('quitar', { jugador: j.id })}>✕</button>}
          </li>))}</ul></section>
      <p className="nota">Si alguien cambia de teléfono o pierde su pantalla, usa 🔗 para mandarle su enlace de reingreso.</p>
    </main>
  )
}

function GestionEquipos({ e, hacer }) {
  const [tam, setTam] = useState(e.sala.tam_equipo), [edita, setEdita] = useState(null)
  const lobby = e.sala.fase === 'lobby', n = e.jugadores.length
  const sin = e.jugadores.filter(j => !e.equipos.some(q => q.id === j.equipo_id))
  if (!lobby) return <main className="contenido"><p className="nota">Los equipos quedan fijos mientras dura la partida.</p><Equipos e={e} /></main>
  return (
    <main className="contenido">
      <section className="tarjeta"><h2>Formar equipos al azar</h2>
        <div className="fila"><label>Integrantes por equipo<select value={tam} onChange={x => setTam(+x.target.value)}>{[2, 3, 4, 5, 6, 7, 8].map(x => <option key={x}>{x}</option>)}</select></label>
          <button className="btn" disabled={n < 2} onClick={() => hacer('equipos_auto', { tam })}>{e.equipos.length ? 'Volver a mezclar' : 'Mezclar'}</button></div>
        {n > 1 && n % tam !== 0 && <p className="alerta">Con {n} personas no salen equipos iguales de {tam}. Podrás autorizarlo al iniciar.</p>}</section>
      <Equipos e={e} extra={q => <div className="herramientas"><button className="icono" aria-label={`Editar ${q.nombre}`} onClick={() => setEdita(q)}>✎</button><button className="icono" aria-label={`Borrar ${q.nombre}`} onClick={() => hacer('equipo_borrar', { equipo: q.id })}>✕</button></div>} />
      <button className="btn suave" onClick={() => hacer('equipo_nuevo')}>Agregar un equipo</button>
      {n > 0 && e.equipos.length > 0 && <section className="tarjeta"><h2>Mover integrantes{sin.length > 0 && <em className="etiqueta">{sin.length} sin equipo</em>}</h2>
        <ul className="gente">{e.jugadores.map(j => <li key={j.id}><Avatar a={j.avatar} t={38} /><div><b>{j.nombre}</b></div>
          <select aria-label={`Equipo de ${j.nombre}`} value={j.equipo_id || ''} onChange={x => hacer('mover', { jugador: j.id, equipo: x.target.value })}><option value="">Sin equipo</option>{e.equipos.map(q => <option key={q.id} value={q.id}>{q.nombre}</option>)}</select></li>)}</ul></section>}
      {edita && <EditarEquipo q={edita} cerrar={() => setEdita(null)} guardar={d => hacer('equipo_editar', { ...d, equipo: edita.id })} />}
    </main>
  )
}

export function ListaTurnos({ lista, cambiar, desde = 0 }) {
  const [abre, setAbre] = useState(null)
  const poner = (i, d) => cambiar(lista.map((t, k) => (k === i ? { ...t, ...d } : t)))
  const mover = (i, d) => { const l = [...lista]; [l[i], l[i + d]] = [l[i + d], l[i]]; cambiar(l) }
  return (
    <>
      {lista.map((t, i) => (
        <article key={i} className="turno">
          <button type="button" className="turno-figura" onClick={() => setAbre(i)} aria-label={`Cambiar figura del turno ${desde + i + 1}`}><Patron casillas={t.variantes[0]} t={76} /><small>Cambiar</small></button>
          <div className="turno-datos">
            <header><b>Turno {desde + i + 1}: {t.figura_nombre}</b><span>
              {i > 0 && <button type="button" className="icono" aria-label="Subir" onClick={() => mover(i, -1)}>↑</button>}
              {i < lista.length - 1 && <button type="button" className="icono" aria-label="Bajar" onClick={() => mover(i, 1)}>↓</button>}
              {(lista.length > 1 || desde > 0) && <button type="button" className="icono" aria-label="Borrar turno" onClick={() => cambiar(lista.filter((_, k) => k !== i))}>✕</button>}</span></header>
            <div className="dos"><label>Premio ($)<input inputMode="decimal" value={t.premio} onChange={x => poner(i, { premio: x.target.value })} /></label>
              <label>Números<select value={t.modalidad} disabled={desde + i === 0} onChange={x => poner(i, { modalidad: x.target.value })}><option value="nueva">Desde cero, cartón nuevo</option><option value="continua">Siguen del turno anterior</option></select></label></div>
            <details><summary>Más opciones</summary>
              <label>Nombre del turno<input value={t.nombre} maxLength={40} placeholder={`Turno ${desde + i + 1}`} onChange={x => poner(i, { nombre: x.target.value })} /></label>
              <label>Regalo o sorpresa<input value={t.premio_texto} maxLength={60} placeholder="Ej. Premio sorpresa" onChange={x => poner(i, { premio_texto: x.target.value })} /></label>
              <div className="dos"><label>Ganadores<select value={t.max_ganadores} onChange={x => poner(i, { max_ganadores: +x.target.value })}>{[1, 2, 3, 4, 5].map(n => <option key={n}>{n}</option>)}</select></label>
                <label>Si hay empate<select value={t.empate} onChange={x => poner(i, { empate: x.target.value })}>{Object.entries(REGLAS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label></div>
              {t.max_ganadores > 1 && <p className="nota">Los ganadores se reparten el premio por igual.</p>}
            </details>
          </div>
        </article>
      ))}
      <button type="button" className="btn suave" onClick={() => cambiar([...lista, turnoNuevo('horizontal', 0)])}>Agregar turno</button>
      {abre != null && <Figuras actual={lista[abre]} cerrar={() => setAbre(null)} elegir={d => { poner(abre, d); setAbre(null) }} />}
    </>
  )
}

function Figuras({ actual, cerrar, elegir }) {
  const [propia, setPropia] = useState(actual.figura === 'propia' ? actual.variantes[0] : null)
  const [nombre, setNombre] = useState(actual.figura === 'propia' ? actual.figura_nombre : 'Figura de la suerte')
  if (propia) return (
    <Ventana titulo="Crea tu figura" cerrar={cerrar}>
      <p className="nota">Toca las casillas que hay que completar.</p>
      <div className="centrar"><Patron t={260} casillas={propia} alTocar={i => setPropia(p => p.includes(i) ? p.filter(x => x !== i) : [...p, i].sort((a, b) => a - b))} /></div>
      <label>Nombre<input value={nombre} maxLength={40} onChange={x => setNombre(x.target.value)} /></label>
      <div className="fila"><button className="btn suave" onClick={() => setPropia(null)}>Ver galería</button>
        <button className="btn" disabled={!propia.some(i => i !== 12)} onClick={() => elegir({ figura: 'propia', figura_nombre: nombre.trim() || 'Figura propia', variantes: [propia] })}>Usar esta figura</button></div>
    </Ventana>
  )
  return (
    <Ventana titulo="Elige la figura" cerrar={cerrar}>
      <div className="galeria figuras">{FIGURAS.map(f => <button key={f.id} className={f.id === actual.figura ? 'si' : ''} onClick={() => elegir({ figura: f.id, figura_nombre: f.nombre, variantes: f.variantes })}><Patron casillas={f.variantes[0]} t={74} /><small>{f.nombre}</small></button>)}
        <button onClick={() => setPropia([])}><Patron t={74} /><small>Crear la mía</small></button></div>
    </Ventana>
  )
}

export const limpiarTurnos = l => l.map((t, i) => ({ ...t, premio: num(t.premio), modalidad: t.modalidad, nombre: t.nombre === `Turno ${i + 1}` ? '' : t.nombre }))

function Turnos({ e, hacer }) {
  const { avisar } = useAvisos()
  const { sala } = e, lobby = sala.fase === 'lobby'
  const editables = () => e.turnos.filter(t => t.orden > sala.turno).map(({ id, orden, terminado, ...t }) => ({ ...t, premio: Number(t.premio), nombre: t.nombre === `Turno ${orden}` ? '' : t.nombre }))
  const [lista, setLista] = useState(editables)
  const [c, setC] = useState({ ...sala, aporte: Number(sala.aporte) })
  useEffect(() => { setLista(editables()) }, [sala.turno])
  const p = (k, v) => setC(x => ({ ...x, [k]: v }))
  const suma = lista.reduce((a, t) => a + num(t.premio), 0)
  return (
    <main className="contenido">
      {lobby && <form className="tarjeta" onSubmit={async ev => { ev.preventDefault(); if (await hacer('config', { ...c, aporte: num(c.aporte) })) avisar('Sala actualizada') }}>
        <h2>Datos de la sala</h2>
        <label>Nombre<input value={c.nombre} maxLength={40} required onChange={x => p('nombre', x.target.value)} /></label>
        <div className="dos"><label>Máximo de personas<input type="number" min="1" max="100" value={c.maximo} onChange={x => p('maximo', x.target.value)} /></label>
          <label>Aporte por persona ($)<input inputMode="decimal" value={c.aporte} onChange={x => p('aporte', x.target.value)} /></label></div>
        <div className="dos"><label>Modo<select value={c.modo} onChange={x => p('modo', x.target.value)}><option value="individual">Individual</option><option value="equipos">Por equipos</option></select></label>
          <label>Cuenta regresiva<select value={c.cuenta} onChange={x => p('cuenta', +x.target.value)}>{[0, 3, 5, 10].map(s => <option key={s} value={s}>{s ? `${s} segundos` : 'Sin cuenta'}</option>)}</select></label></div>
        {c.modo === 'equipos' ? <label>Premio del equipo<select value={c.reparto} onChange={x => p('reparto', x.target.value)}><option value="dividir">Se divide entre los integrantes</option><option value="grupal">Se entrega al equipo</option></select></label>
          : <label className="auto"><input type="checkbox" checked={c.permitir_tarde} onChange={x => p('permitir_tarde', x.target.checked)} />Dejar entrar a gente después de iniciar</label>}
        <button className="btn">Guardar sala</button></form>}
      {sala.fase !== 'fin' && <section className="tarjeta"><h2>{lobby ? 'Turnos y premios' : 'Turnos que faltan'}</h2>
        <ListaTurnos lista={lista} cambiar={setLista} desde={sala.turno} />
        <p className="total">Suma de estos premios <b>{dinero(suma)}</b></p>
        {lobby && Number(sala.aporte) > 0 && suma > cuentas(e).esperado && <p className="alerta">Supera lo máximo que se puede recaudar: {dinero(cuentas(e).esperado)}.</p>}
        <button className="btn grande" onClick={async () => { if (await hacer('turnos', { turnos: limpiarTurnos(lista) })) avisar('Turnos guardados') }}>Guardar turnos</button></section>}
      {!lobby && <section className="tarjeta"><h2>Ya presentados</h2><ul className="lista-premios">{e.turnos.filter(t => t.orden <= sala.turno).map(t => <li key={t.id}><span>{t.orden}. {t.figura_nombre}</span><b>{premioDe(t)}</b></li>)}</ul></section>}
    </main>
  )
}

function Dinero({ e, hacer }) {
  const c = cuentas(e), gs = e.ganadores.filter(g => g.estado === 'confirmado')
  return (
    <main className="contenido">
      <section className="tarjeta"><h2><Img n="dinero" t={28} />Recaudación y premios</h2>
        <dl className="cuentas">
          <div><dt>Esperado <small>{e.sala.maximo} personas × {dinero(e.sala.aporte)}</small></dt><dd>{dinero(c.esperado)}</dd></div>
          <div><dt>Recaudado <small>{c.pagados} de {e.jugadores.length} registrados pagaron</small></dt><dd>{dinero(c.recaudado)}</dd></div>
          <div><dt>Asignado a premios <small>{e.turnos.length} turnos</small></dt><dd>{dinero(c.asignado)}</dd></div>
          <div className={'saldo' + (c.resta < 0 ? ' mal' : '')}><dt>{c.resta < 0 ? 'Falta' : 'Saldo restante'}</dt><dd>{dinero(Math.abs(c.resta))}</dd></div></dl>
        {c.resta < 0 && <p className="alerta">Los premios superan el dinero recaudado hasta ahora.</p>}
        <p className="nota">La app no cobra nada. Marca los pagos en Participantes conforme recibas el dinero.</p></section>
      <section className="tarjeta"><h2>Premios entregados</h2>{!gs.length && <p className="vacio">Aquí aparecerán los ganadores.</p>}
        <ul className="gente">{gs.map(g => { const t = e.turnos[g.orden - 1]; return <li key={g.id}><Avatar a={g.avatar} t={42} /><div><b>{g.nombre}</b><small>Turno {g.orden} · {[Number(g.monto) > 0 && dinero(g.monto), t.premio_texto].filter(Boolean).join(' + ')}</small></div>
          <button className={'pago' + (g.entregado ? ' si' : '')} aria-pressed={g.entregado} onClick={() => hacer('entregado', { ganador: g.id, valor: !g.entregado })}>{g.entregado ? 'Entregado' : 'Por entregar'}</button></li> })}</ul></section>
    </main>
  )
}

const Historial = ({ e }) => (
  <main className="contenido">
    <section className="tarjeta"><h2>Partidas anteriores</h2>{!e.historial.length && <p className="vacio">Se guardan aquí cuando empiezas otra partida con los mismos.</p>}
      {e.historial.map(h => <details key={h.fecha}><summary>{new Date(h.fecha).toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short' })} · {h.participantes} personas · {dinero(h.recaudado)}</summary>
        <ul className="lista-premios">{h.turnos.map((t, i) => <li key={i}><span>{t.figura}: {t.ganadores.map(g => g.nombre).join(', ') || 'sin ganador'}</span><b>{premioDe(t)}</b></li>)}</ul>
        {h.rondas.map((r, i) => <p key={i} className="nota">Ronda {i + 1}: {r.join(', ')}</p>)}</details>)}</section>
    <section className="tarjeta"><h2>Registro de la sala</h2><ul className="bitacora">{e.bitacora.map((b, i) => <li key={i}><time>{new Date(b.momento).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })}</time>{b.texto}</li>)}</ul></section>
  </main>
)
