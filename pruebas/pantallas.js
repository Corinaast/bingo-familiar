// Recorre partidas completas en varios teléfonos simulados (se ejecuta con Playwright).
async (page) => {
  const B='https://corinaast.github.io/bingo-familiar/', D='capturas/';
  const br=await page.context().browser().browserType().launch({headless:true,channel:'chrome'}).catch(()=>page.context().browser().browserType().launch({headless:true}));
  const correr=async(nom,equipos,gente)=>{
    const log=[],ab=[];let paso='';
    const mk=async(w,h)=>{const c=await br.newContext({viewport:{width:w,height:h},isMobile:true,hasTouch:true});c.setDefaultTimeout(15000);const p=await c.newPage();p.on('pageerror',e=>log.push('ERR '+e.message));ab.push(p);return p};
    const foto=(p,f,full)=>p.screenshot({path:D+nom+'-'+f+'.png',fullPage:!!full});
    const ancho=async(p,f)=>{paso=f;const [s,i]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);if(s>i||i>400)log.push(`DESBORDE ${f} ${s}/${i}`)};
    try{
      const a=await mk(390,800);await a.goto(B);await foto(a,'inicio');await a.getByText('Organizar un bingo').click();
      if(equipos)await a.getByText('Un cartón compartido').click();
      await ancho(a,'crear');await foto(a,'crear');
      if(equipos){await a.getByRole('button',{name:/Cambiar figura del turno 1/}).click();await a.getByText('Crear la mía').click();await a.getByRole('button',{name:'Fila 1, columna 1'}).click();await a.getByRole('button',{name:'Fila 5, columna 5'}).click();await a.getByText('Usar esta figura').click()}
      await a.getByText('Crear sala').click();await a.waitForURL(/panel=/);
      const code=new URL(a.url()).searchParams.get('panel');
      const ps=await Promise.all(gente.map(async n=>{const p=await mk(360,740);await p.goto(B+'?sala='+code);await p.getByLabel('¿Cómo te llamas?').fill(n);await p.getByText('¡Quiero participar!').click();await p.getByText('Esperando a la coordinadora').waitFor();return p}));
      for(const n of gente)await a.getByText(n,{exact:true}).first().waitFor();
      if(equipos){await a.getByRole('button',{name:'Equipos',exact:true}).click();await a.getByRole('combobox').first().selectOption('2');await a.getByRole('button',{name:'Mezclar'}).click();await a.getByText('Volver a mezclar').waitFor();await ancho(a,'equipos');await ps[0].getByText('Tu equipo').waitFor();await foto(ps[0],'lobby');await a.getByRole('button',{name:'Juego',exact:true}).click()}
      else{await foto(ps[0],'lobby');await a.getByRole('button',{name:'Participantes'}).click();await a.getByText('Todos pagaron').click();await a.getByText('Pagó').first().waitFor();await ancho(a,'gente');await a.getByRole('button',{name:'Dinero'}).click();await ancho(a,'dinero');await foto(a,'dinero');await a.getByRole('button',{name:'Turnos',exact:true}).click();await ancho(a,'turnos');await a.getByRole('button',{name:'Juego',exact:true}).click()}
      await foto(a,'sala');await a.getByText('Continuar e iniciar partida').click();await a.getByText('Sí, continuar').click();
      for(let t=1;t<=2;t++){
        paso='turno '+t;await ps[0].getByText('¡Estoy listo!').click();await ps[0].waitForTimeout(700);await ancho(ps[0],'reto');if(t===1)await foto(ps[0],'reto');
        await a.getByText('Comenzar bingo').click();await a.waitForTimeout(800);await a.getByRole('button',{name:'Extraer número'}).waitFor();
        if(t===1&&equipos)await ps[0].getByRole('switch').click({force:true,timeout:15000});
        await a.locator('.cuenta').waitFor({state:'detached'});
        await a.getByRole('button',{name:'Extraer número'}).click();await a.waitForTimeout(3600);if(t===1)await foto(a,'control',true);
        await a.evaluate(async code=>{const k=JSON.parse(localStorage['bingo.salas'])[code].admin;const f=(n,b)=>fetch(BINGO.supabaseUrl+'/rest/v1/rpc/'+n,{method:'POST',headers:{'Content-Type':'application/json',apikey:BINGO.supabaseKey},body:JSON.stringify({codigo:code,clave:k,...b})}).then(r=>r.json());for(;;){const e=await f('bingo_estado',{});if(e.sala.fase!=='jugando')break;await f('bingo_admin',{accion:'extraer',datos:{esperado:e.bolas.length}})}},code);
        await a.getByText(/Confirmar (ganador|resultado)/).waitFor();await a.waitForTimeout(3600);await ancho(a,'verificar');
        let canto=0;for(const p of ps){if(await p.getByText('¡Completaste la figura!').count()){await foto(p,'bingo');await p.getByRole('button',{name:'¡BINGO!'}).click({force:true});await p.getByText('¡Cantado!').waitFor();canto++;break}}
        log.push(`turno ${t}: canto valido ${canto}`);if(t===1)await foto(a,'verificar',true);
        await a.getByText(/Confirmar (ganador|resultado)/).click();
        await ps[0].getByText(/¡ganó!|¡ganaron!/).waitFor();await ps[0].waitForTimeout(500);await ancho(ps[0],'ganador');
        if(t===1){await ps[0].reload();await ps[0].getByText(/¡ganó!|¡ganaron!/).waitFor();await ps[0].waitForTimeout(500);await foto(ps[0],'ganador')}
        await a.getByText(t===1?'Continuar al turno 2':'Ver resultados finales').click();
      }
      await ps[0].getByText('¡Gracias por jugar!').waitFor();log.push('final ok');await foto(ps[0],'final');
      await a.getByText('Otra partida con los mismos').click();await ps[0].getByText('Esperando a la coordinadora').waitFor();log.push('reinicio ok');
    }catch(e){log.push('FALLO tras '+paso+': '+e.message.replace(/\u001b\[\d+m/g,'').slice(0,700));for(const [i,p] of ab.slice(0,2).entries())await foto(p,'fallo'+i).catch(()=>{})}
    return {nom,log};
  };
  const r=await Promise.all([correr('ind',false,['Maria','Carlos','Andrea']),correr('eq',true,['Luis','Pedro','Sofia','Rosa','Daniela'])]);
  await br.close();return r;
}
