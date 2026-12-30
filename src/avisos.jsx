import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

const Ctx = createContext()
export const useAvisos = () => useContext(Ctx)

export function Avisos({ children }) {
  const [texto, setTexto] = useState(null)
  const [pregunta, setPregunta] = useState(null)
  const reloj = useRef()
  const avisar = useCallback((t, tipo = '') => {
    clearTimeout(reloj.current); setTexto({ t, tipo }); reloj.current = setTimeout(() => setTexto(null), 3800)
  }, [])
  const confirmar = useCallback((t, si = 'Continuar') => new Promise(r => setPregunta({ t, si, r })), [])
  // Ejecuta una acción; si el servidor pide confirmación, pregunta y la repite autorizada.
  const intentar = useCallback(async (fn, datos = {}) => {
    try { return await fn(datos) } catch (e) {
      const [marca, msj] = e.message.split('|')
      if (marca !== 'CONFIRMAR') { avisar(e.message, 'mal'); return null }
      if (!await confirmar(msj, 'Sí, continuar')) return null
      try { return await fn({ ...datos, autorizar: true }) } catch (e2) { avisar(e2.message, 'mal'); return null }
    }
  }, [avisar, confirmar])
  const responder = v => { pregunta.r(v); setPregunta(null) }
  return (
    <Ctx.Provider value={{ avisar, confirmar, intentar }}>
      {children}
      {texto && <div className={'aviso ' + texto.tipo} role="status">{texto.t}</div>}
      {pregunta && (
        <Ventana cerrar={() => responder(false)}>
          <p className="pregunta">{pregunta.t}</p>
          <div className="fila"><button className="btn suave" onClick={() => responder(false)}>Cancelar</button>
            <button className="btn" autoFocus onClick={() => responder(true)}>{pregunta.si}</button></div>
        </Ventana>
      )}
    </Ctx.Provider>
  )
}

export function Ventana({ titulo, cerrar, children }) {
  useEffect(() => {
    const t = e => e.key === 'Escape' && cerrar()
    addEventListener('keydown', t)
    return () => removeEventListener('keydown', t)
  })
  return (
    <div className="velo" onClick={e => e.target === e.currentTarget && cerrar()}>
      <div className="ventana" role="dialog" aria-modal="true" aria-label={titulo || 'Confirmar'}>
        {titulo && <header><h2>{titulo}</h2><button className="cerrar" onClick={cerrar} aria-label="Cerrar">✕</button></header>}
        {children}
      </div>
    </div>
  )
}
