import { useEffect, useRef, useState } from 'react'
import { accesos, guardarAcceso, rpc, usePantallaEncendida, useSala } from './api.js'
import { Ventana, useAvisos } from './avisos.jsx'
import { ANIMALES, alAzar, avance, dinero, premioDe, sonido } from './juego.js'
import { Avatar, Carton, Confeti, Cuenta, Escenario, Img, Logo, Objetivo, Presentacion, Ranking, ganadoresDe, parte } from './piezas.jsx'

export const Galeria = ({ valor, elegir }) => (
  <div className="galeria">
    {Object.entries(ANIMALES).map(([k, n]) => (
      <button key={k} type="button" className={k === valor ? 'si' : ''} aria-pressed={k === valor} onClick={() => elegir(k)}><Img n={k} t={48} /><small>{n}</small></button>
    ))}
  </div>
)

export function Jugador({ codigo }) {
  const [clave, setClave] = useState(() => accesos()[codigo]?.jugador)
  const { e, girando, error, pedir } = useSala(codigo, clave)
  const { intentar } = useAvisos()
  usePantallaEncendida()
  const hacer = async (accion, datos) => {
    const r = await intentar(d => rpc('bingo_jugador', { codigo, clave, accion, datos: d }), datos)
    await pedir()
    return r
  }
  if (!e) return <main className="centro"><Logo /><p>{error || 'Entrando a la sala…'}</p>{error && <a className="btn suave" href="./">Volver al inicio</a>}</main>
  if (e.visitante) return <Registro e={e} entrar={c => { guardarAcceso(codigo, { jugador: c, nombre: e.sala.nombre }); setClave(c) }} />

  const p = { e, hacer, girando }
  const { fase } = e.sala
  return (
    <>
      {error && <div className="sin-red" role="status">{error}</div>}
      {fase === 'lobby' ? <Lobby {...p} />
        : fase === 'presentacion' ? <Presentacion e={e}>
            <button className="btn grande" disabled={e.yo.listo} onClick={() => hacer('listo')}>{e.yo.listo ? '¡Listo! Esperando a los demás' : '¡Estoy listo!'}</button>
            <p className="nota">{e.jugadores.filter(j => j.listo).length} de {e.jugadores.length} preparados</p>
          </Presentacion>
        : fase === 'ganador' ? <Ganador e={e}><p className="nota">Esperando a la coordinadora…</p></Ganador>
        : fase === 'fin' ? <Final e={e} />
        : <Partida key={e.sala.ronda + '-' + e.sala.turno} {...p} />}
    </>
  )
}

function Registro({ e, entrar }) {
  const [nombre, setNombre] = useState('')
  const [avatar, setAvatar] = useState(alAzar)
  const [ver, setVer] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const { intentar } = useAvisos()
  const { sala } = e
  const libre = sala.maximo - e.cantidad
  const enviar = async ev => {
    ev.preventDefault(); setOcupado(true); sonido.despertar()
    const r = await intentar(() => rpc('bingo_unirse', { codigo: sala.codigo, nombre, avatar }))
    setOcupado(false)
    if (r) { sonido.entrar(); entrar(r.clave) }
  }
  return (
    <main className="centro">
      <Logo />
      <h2 className="sala-nombre">{sala.nombre}</h2>
      {!sala.abierta || libre <= 0
        ? <div className="tarjeta"><p>{!sala.abierta ? (sala.fase === 'fin' ? 'Esta partida ya terminó.' : 'La partida ya empezó y no recibe más jugadores.') : 'La sala está llena.'}</p>
            <p className="nota">¿Ya estabas jugando? Pide a la coordinadora tu enlace de reingreso.</p></div>
        : <form className="tarjeta registro" onSubmit={enviar}>
            <button type="button" className="mi-avatar" onClick={() => setVer(true)}><Avatar a={avatar} t={112} /><span>Cambiar animalito</span></button>
            <label>¿Cómo te llamas?<input value={nombre} onChange={x => setNombre(x.target.value)} maxLength={18} required autoComplete="given-name" placeholder="Tu nombre" /></label>
            <button className="btn grande" disabled={ocupado}>¡Quiero participar!</button>
            <p className="nota">{Number(sala.aporte) > 0 && <>Aporte: <b>{dinero(sala.aporte)}</b>, se entrega a la coordinadora. </>}{libre === 1 ? 'Queda 1 cupo.' : `Quedan ${libre} cupos.`}</p>
          </form>}
      {ver && <Ventana titulo="Elige tu animalito" cerrar={() => setVer(false)}><Galeria valor={avatar} elegir={a => { setAvatar(a); setVer(false) }} /></Ventana>}
    </main>
  )
}

export function CuadriculaJugadores({ e, yo }) {
  return (
    <ul className="cuadricula">
      {e.jugadores.map(j => (
        <li key={j.id} className={j.id === yo ? 'yo' : ''}><Avatar a={j.avatar} t={60} off={!j.conectado} />
          <span><i className={'punto' + (j.conectado ? '' : ' off')} title={j.conectado ? 'Conectado' : 'Sin conexión'} />{j.nombre}</span></li>
      ))}
    </ul>
  )
}

function Lobby({ e, hacer }) {
  const [ver, setVer] = useState(null)
  const cuantos = useRef(e.jugadores.length)
  useEffect(() => { if (e.jugadores.length > cuantos.current) sonido.entrar(); cuantos.current = e.jugadores.length }, [e.jugadores.length])
  const mio = e.equipos.find(q => q.id === e.yo.equipo_id)
  const equipos = e.sala.modo === 'equipos' && e.equipos.length > 0
  return (
    <main className="lobby">
      <Logo />
      <p className="datos-sala"><span><Img n="personas" t={20} />{e.sala.nombre}</span><span>Código: <b>{e.sala.codigo}</b></span></p>
      <div className="bienvenida"><b>¡Te damos la bienvenida, {e.yo.nombre}!</b><span>Esperando a la coordinadora<i className="puntos" /></span></div>
      <div className="fila"><button className="btn suave" onClick={() => setVer('avatar')}><Img n={e.yo.avatar} t={26} />Cambiar mi animalito</button>
        {mio && <button className="btn suave" onClick={() => setVer('equipo')}><Img n={mio.mascota} t={26} />Editar mi equipo</button>}</div>
      {equipos ? <Equipos e={e} mio={mio?.id} /> : <CuadriculaJugadores e={e} yo={e.yo.id} />}
      <p className="contador"><Img n="personas" t={24} />{e.jugadores.filter(j => j.conectado).length} conectados · {e.jugadores.length} / {e.sala.maximo} participantes</p>
      <section className="tarjeta"><h2><Img n="regalo" t={26} />Premios de hoy</h2><ul className="lista-premios">
        {e.turnos.map(t => <li key={t.id}><span>{t.orden}. {t.figura_nombre}</span><b>{premioDe(t)}</b></li>)}</ul></section>
      {ver === 'avatar' && <Ventana titulo="Elige tu animalito" cerrar={() => setVer(null)}><Galeria valor={e.yo.avatar} elegir={avatar => { hacer('avatar', { avatar }); setVer(null) }} /></Ventana>}
      {ver === 'equipo' && mio && <EditarEquipo q={mio} cerrar={() => setVer(null)} guardar={d => hacer('equipo', d)} />}
    </main>
  )
}

export function EditarEquipo({ q, cerrar, guardar }) {
  const [nombre, setNombre] = useState(q.nombre), [mascota, setMascota] = useState(q.mascota)
  return (
    <Ventana titulo="Editar equipo" cerrar={cerrar}>
      <form onSubmit={async ev => { ev.preventDefault(); if (await guardar({ nombre, mascota })) cerrar() }}>
        <label>Nombre del equipo<input value={nombre} maxLength={20} required onChange={x => setNombre(x.target.value)} /></label>
        <Galeria valor={mascota} elegir={setMascota} />
        <button className="btn grande">Guardar</button>
      </form>
    </Ventana>
  )
}

export const Equipos = ({ e, mio, extra }) => (
  <div className="equipos">
    {e.equipos.map((q, i) => {
      const gente = e.jugadores.filter(j => j.equipo_id === q.id)
      return (
        <article key={q.id} className={`equipo k${i % 5}` + (q.id === mio ? ' yo' : '')}>
          <span className="escudo"><Img n={q.mascota} t={52} /></span>
          <div><h3>{q.nombre}{q.id === mio && <em>Tu equipo</em>}</h3><small>{gente.length} {gente.length === 1 ? 'integrante' : 'integrantes'}</small>
            <ul>{gente.map(j => <li key={j.id}><Avatar a={j.avatar} t={28} off={!j.conectado} />{j.nombre}</li>)}</ul></div>
          {extra?.(q)}
        </article>
      )
    })}
  </div>
)

function Partida({ e, hacer, girando }) {
  const { avisar } = useAvisos()
  const t = e.turnos[e.sala.turno - 1], c = e.carton, { fase } = e.sala
  const [son, setSon] = useState(sonido.activo)
  const a = c && avance(c.nums, t.variantes, e.bolas)
  const antes = useRef(a?.faltan)
  useEffect(() => {
    if (a && a.faltan === 1 && antes.current > 1) { sonido.cerca(); navigator.vibrate?.([120, 80, 120]); avisar('¡Atención! Te falta solo 1 número', 'oro') }
    if (a) antes.current = a.faltan
  }, [a?.faltan])
  if (!c) return <main className="centro"><Logo /><Img n="reloj" t={80} /><h2>Entras en la próxima ronda</h2><p>Recibirás tu cartón cuando empiece un turno con cartones nuevos.</p><Ranking e={e} /></main>
  const auto = e.yo.automatico
  const marcadas = auto ? e.bolas : c.marcas
  const mio = e.ganadores.find(g => g.carton_id === c.id && g.turno_id === t.id && g.estado === 'pendiente')
  const cantar = async () => {
    const r = await hacer('bingo')
    if (r?.ok === false) avisar(r.faltan === 1 ? 'Todavía no: te falta 1 número' : `Todavía no: te faltan ${r.faltan} números`)
    else if (r) sonido.triunfo()
  }
  const equipo = e.equipos.find(q => q.id === e.yo.equipo_id)
  return (
    <main className="partida">
      <header className="arriba"><Avatar a={equipo?.mascota || e.yo.avatar} t={36} /><b>{equipo ? `Equipo ${equipo.nombre}` : e.yo.nombre}</b>
        <button className="sonido" aria-label={son ? 'Quitar sonido' : 'Poner sonido'} onClick={() => setSon(sonido.cambiar())}>{son ? '🔊' : '🔇'}</button></header>
      <Escenario bolas={e.bolas} girando={girando} />
      <Objetivo turno={t} total={e.turnos.length} />
      {fase === 'pausa' && <p className="cinta">Juego en pausa</p>}
      {fase === 'verificando' && !mio && <p className="cinta oro">¡Alguien completó la figura! Verificando…</p>}
      <Carton nums={c.nums} marcadas={marcadas} turno={t} bolas={e.bolas}
        alTocar={auto ? null : n => e.bolas.includes(n) ? hacer('marcar', { numero: n }) : avisar(`El ${n} todavía no ha salido`)} />
      <div className="progreso"><span className="barra"><i className={a.faltan <= 1 ? 'casi' : ''} style={{ width: `${a.hechas / a.total * 100}%` }} /></span>
        <b>{a.hechas}/{a.total}</b><span>{a.faltan ? `Te falta${a.faltan > 1 ? 'n' : ''} ${a.faltan}` : '¡Completo!'}</span></div>
      <div className="abajo">
        <button className="btn suave modo" role="switch" aria-checked={auto} onClick={() => hacer('automatico', { valor: !auto })}><i className={'interruptor' + (auto ? ' si' : '')} />Marcado {auto ? 'automático' : 'manual'}</button>
        <button className={'btn bingo' + (mio ? ' late' : '')} disabled={Boolean(mio?.cantado) || girando} onClick={cantar}>{mio?.cantado ? '¡Cantado!' : '¡BINGO!'}</button>
      </div>
      {mio && <p className="cinta oro">{mio.cantado ? 'Tu bingo es válido. La coordinadora lo está confirmando…' : '¡Completaste la figura! Presiona ¡BINGO!'}</p>}
      {!auto && <p className="nota">Toca los números que salgan. Si se te pasa uno, igual cuenta para ganar.</p>}
      <Ranking e={e} miCarton={c.id} />
      <Cuenta e={e} />
    </main>
  )
}

export function Ganador({ e, children }) {
  const t = e.turnos[e.sala.turno - 1], gs = ganadoresDe(e, e.sala.turno)
  const desempate = e.ganadores.filter(g => g.orden === t.orden && g.bola_desempate)
  useEffect(() => { sonido.triunfo() }, [])
  return (
    <main className="ganador">
      <Confeti />
      <div className="podio">{gs.slice(0, 4).map(g => <Img key={g.id} n={g.avatar} t={gs.length > 1 ? 96 : 168} className="campeon" />)}<Img n="trofeo" t={gs.length > 1 ? 64 : 92} className="copa" /></div>
      <h1 className="cinta-ganador">{e.sala.modo === 'equipos' && gs.length === 1 ? 'Equipo ' : ''}{gs.map(g => g.nombre).join(' y ')}<small>{gs.length > 1 ? '¡ganaron!' : '¡ganó!'}</small></h1>
      <p className="premio-grande"><Img n="dinero" t={36} /><span>Premio: <b>{gs.length > 1 && Number(gs[0]?.monto) > 0 ? `${dinero(gs[0].monto)} para cada ganador` : premioDe(t)}</b></span></p>
      <p>{t.figura_nombre} · Turno {t.orden} · {gs.at(-1)?.bolas} bolas</p>
      {gs.map(g => g.integrantes.length > 0 && <div key={g.id} className="tarjeta"><ul className="integrantes">{g.integrantes.map(j => <li key={j.nombre}><Avatar a={j.avatar} t={44} />{j.nombre}</li>)}</ul>
        {parte(e, g) != null && <p>{dinero(parte(e, g))} para cada integrante</p>}</div>)}
      {desempate.length > 0 && <p className="nota">Desempate con bola más alta: {desempate.map(g => `${g.nombre} ${g.bola_desempate}`).join(', ')}</p>}
      {children}
    </main>
  )
}

export function Final({ e, children }) {
  return (
    <main className="ganador">
      <Confeti /><Img n="confeti" t={96} /><h1>¡Gracias por jugar!</h1><p>Estos son los ganadores de {e.sala.nombre}</p>
      <section className="tarjeta"><ul className="resultados">
        {e.turnos.filter(t => t.orden <= e.sala.turno).map(t => {
          const gs = ganadoresDe(e, t.orden)
          return <li key={t.id}><small>Turno {t.orden} · {t.figura_nombre}</small>
            {gs.length ? gs.map(g => <div key={g.id}><Avatar a={g.avatar} t={42} /><b>{g.nombre}</b><span>{Number(g.monto) > 0 ? dinero(g.monto) : t.premio_texto || premioDe(t)}</span></div>) : <div><span>Sin ganador</span></div>}</li>
        })}</ul></section>
      {children}
    </main>
  )
}
