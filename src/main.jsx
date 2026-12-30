import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/baloo-2/latin-600.css'
import '@fontsource/baloo-2/latin-800.css'
import '@fontsource/nunito/latin-500.css'
import '@fontsource/nunito/latin-800.css'
import './estilo.css'
import { accesos, guardarAcceso, rpc } from './api.js'
import { Avisos, useAvisos } from './avisos.jsx'
import { dinero } from './juego.js'
import { Img, Logo } from './piezas.jsx'
import { Jugador } from './jugador.jsx'
import { Admin, ListaTurnos, limpiarTurnos, turnoNuevo } from './admin.jsx'

// Los enlaces personales traen la llave después de #, que nunca se envía al servidor web.
const q = new URLSearchParams(location.search)
const sala = q.get('sala')?.toUpperCase(), panel = q.get('panel')?.toUpperCase()
const llave = new URLSearchParams(location.hash.slice(1)).get('k')
if (llave && (sala || panel)) {
  guardarAcceso(sala || panel, sala ? { jugador: llave } : { admin: llave })
  history.replaceState(null, '', location.pathname + location.search)
}

function Inicio() {
  const [crear, setCrear] = useState(false), [codigo, setCodigo] = useState('')
  const mias = Object.entries(accesos()).sort((a, b) => b[1].fecha - a[1].fecha).slice(0, 6)
  if (crear) return <Crear volver={() => setCrear(false)} />
  return (
    <main className="centro inicio">
      <Logo />
      <div className="desfile">{['conejo', 'panda', 'zorro', 'tigre', 'rana'].map(a => <Img key={a} n={a} t={64} />)}</div>
      <button className="btn grande" onClick={() => setCrear(true)}>Organizar un bingo</button>
      <form className="tarjeta" onSubmit={e => { e.preventDefault(); location.search = '?sala=' + encodeURIComponent(codigo.trim().toUpperCase()) }}>
        <label>¿Te invitaron? Escribe el código<input className="input-codigo" value={codigo} onChange={e => setCodigo(e.target.value)} maxLength={6} required autoCapitalize="characters" autoComplete="off" placeholder="ABC234" /></label>
        <button className="btn suave">Entrar a la sala</button></form>
      {mias.length > 0 && <section className="tarjeta"><h2>Tus salas</h2><ul className="lista-premios">{mias.map(([c, a]) => <li key={c}><span>{a.nombre || 'Sala'} · {c}</span><span className="fila">
        {a.admin && <a className="btn chico" href={`?panel=${c}`}>Coordinar</a>}{a.jugador && <a className="btn suave chico" href={`?sala=${c}`}>Jugar</a>}</span></li>)}</ul></section>}
    </main>
  )
}

function Crear({ volver }) {
  const [d, setD] = useState({ nombre: 'Bingo Familiar de Fin de Año', maximo: 15, aporte: 1, modo: 'individual', tam_equipo: 3 })
  const [turnos, setTurnos] = useState([turnoNuevo('esquinas', 5), turnoNuevo('llena', 10)])
  const [ocupado, setOcupado] = useState(false)
  const { intentar } = useAvisos()
  const p = (k, v) => setD(x => ({ ...x, [k]: v }))
  const n = v => Number(String(v).replace(',', '.')) || 0
  const junta = n(d.maximo) * n(d.aporte), suma = turnos.reduce((a, t) => a + n(t.premio), 0), resta = junta - suma
  const enviar = async ev => {
    ev.preventDefault(); setOcupado(true)
    const r = await intentar(() => rpc('bingo_crear', { datos: { ...d, maximo: n(d.maximo), aporte: n(d.aporte), turnos: limpiarTurnos(turnos) } }))
    setOcupado(false)
    if (r) { guardarAcceso(r.codigo, { admin: r.clave, nombre: d.nombre }); location.search = '?panel=' + r.codigo }
  }
  return (
    <form className="contenido crear" onSubmit={enviar}>
      <header className="panel-cab"><button type="button" className="icono" aria-label="Volver" onClick={volver}>←</button><b>Organizar un bingo</b></header>
      <section className="tarjeta"><label>Nombre del bingo<input value={d.nombre} maxLength={40} required onChange={x => p('nombre', x.target.value)} /></label>
        <div className="dos"><label>¿Cuántas personas?<input type="number" min="1" max="100" required value={d.maximo} onChange={x => p('maximo', x.target.value)} /></label>
          <label>Aporte de cada una ($)<input inputMode="decimal" value={d.aporte} onChange={x => p('aporte', x.target.value)} /></label></div>
        <fieldset className="opciones"><legend>¿Cómo juegan?</legend>
          {[['individual', 'zorro', 'Individual', 'Cada quien con su cartón'], ['equipos', 'personas', 'Por equipos', 'Un cartón compartido']].map(([k, i, t, s]) =>
            <label key={k} className={d.modo === k ? 'si' : ''}><input type="radio" name="modo" checked={d.modo === k} onChange={() => p('modo', k)} /><Img n={i} t={40} /><b>{t}</b><small>{s}</small></label>)}</fieldset></section>
      <section className="tarjeta"><h2><Img n="trofeo" t={26} />Turnos y premios</h2><ListaTurnos lista={turnos} cambiar={setTurnos} />
        <dl className="cuentas"><div><dt>Se juntan</dt><dd>{dinero(junta)}</dd></div><div><dt>Premios</dt><dd>{dinero(suma)}</dd></div>
          <div className={'saldo' + (resta < 0 ? ' mal' : '')}><dt>{resta < 0 ? 'Falta' : 'Sobra'}</dt><dd>{dinero(Math.abs(resta))}</dd></div></dl></section>
      <button className="btn grande" disabled={ocupado}>Crear sala</button>
    </form>
  )
}

createRoot(document.getElementById('raiz')).render(
  <Avisos>{panel ? <Admin codigo={panel} /> : sala ? <Jugador codigo={sala} /> : <Inicio />}</Avisos>,
)
