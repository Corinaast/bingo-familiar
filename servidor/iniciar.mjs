// Enciende el bingo, crea el enlace público y abre el panel en el navegador.
import { spawn } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { arrancar } from './servidor.mjs'

const puerto = 4321, local = `http://localhost:${puerto}`
const abrir = () => { if (!process.argv.includes('--sin-abrir')) spawn('cmd', ['/c', 'start', '', local], { stdio: 'ignore', windowsHide: true }) }

console.log('\n  BINGO FAMILIAR\n  Encendiendo, espera unos segundos...')
let s
try { s = await arrancar({ puerto }) } catch (e) {
  if (e.code === 'EADDRINUSE') { console.log('\n  El bingo ya estaba encendido en otra ventana. Abriendo el panel...'); abrir(); await new Promise(r => setTimeout(r, 2000)); process.exit(0) }
  throw e
}

const instalado = 'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe'
const vacio = join(tmpdir(), 'bingo-cloudflared.yml')
writeFileSync(vacio, '') // ignora configuraciones de otros túneles de la PC
let tunel, cerrando = false
function conectar() {
  tunel = spawn(existsSync(instalado) ? instalado : 'cloudflared', ['tunnel', '--config', vacio, '--no-autoupdate', '--url', `http://127.0.0.1:${puerto}`], { windowsHide: true })
  tunel.on('error', () => console.log('\n  No se encontró cloudflared, así que no hay enlace público.'))
  tunel.stderr.on('data', d => {
    const u = String(d).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0]
    if (u && u !== s.info.publica) { s.info.publica = u; console.log(`\n  Enlace público: ${u}\n  Crea la sala y comparte la invitación desde tu panel.`) }
  })
  tunel.on('exit', () => {
    if (cerrando) return
    s.info.publica = null
    console.log('\n  Se cortó el enlace público. Creando otro; tendrás que compartir la nueva invitación...')
    setTimeout(conectar, 4000)
  })
}
conectar()

// Mientras el bingo esté encendido, Windows no suspende la PC por inactividad.
const despierta = spawn('powershell', ['-NoProfile', '-Command',
  `Add-Type -Namespace W -Name P -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'; ` +
  `while (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue) { [void][W.P]::SetThreadExecutionState(1); Start-Sleep 30 }`], { stdio: 'ignore', windowsHide: true })
despierta.on('error', () => {})
console.log(`\n  Tu panel: ${local}\n  NO cierres esta ventana ni la tapa de la laptop mientras juegan.`)
abrir()

const salir = async () => { if (cerrando) return; cerrando = true; tunel?.kill(); despierta.kill(); await s.cerrar(); process.exit(0) }
process.on('SIGINT', salir); process.on('SIGTERM', salir); process.on('SIGHUP', salir)
