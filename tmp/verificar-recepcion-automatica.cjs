const {chromium}=require('C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1026-487-0_26.1026.487.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright');
const assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1024,height:1000}});
 const login=await page.request.post('http://localhost:5173/api/auth/login',{data:{email:'appprueba695@gmail.com',password:'Cliente123!'}});
 assert.equal(login.status(),200);
 const auth=await login.json();
 const catalog=await (await page.request.get('http://localhost:5173/api/mapas/catalogo',{headers:{Authorization:'Bearer '+auth.accessToken}})).json();
 let captures=0;page.on('response',r=>{if(r.url().endsWith('/api/estacion/medir') && r.status()===200)captures++;});
 await page.goto('http://localhost:5173/app/nuevo');
 for(const place of [catalog.lugares[0],catalog.lugares[10]]){
  await page.getByPlaceholder('Busca colonia, plaza, escuela…').first().fill(place.nombre);
  await page.getByRole('button').filter({has:page.getByText(place.nombre,{exact:true})}).click();
 }
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await page.getByText(/Recepción automática/).waitFor();
 assert.equal(await page.getByText('Tamaño rápido',{exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:/Capturar medición|Usar estas medidas/}).count(),0);
 assert.equal(await page.getByLabel('Paquete de muestra').count(),0);
 assert.equal(await page.getByLabel('Peso kg',{exact:true}).getAttribute('readonly'),'');
 assert.ok(Number(await page.getByLabel('Peso kg',{exact:true}).inputValue())>0);
 await page.waitForTimeout(6100);
 assert.ok(captures>=2,'La estación debe recibir sin botones');
 await page.getByLabel('¿Quién recibe?',{exact:true}).fill('Persona de prueba');
 await page.getByText('Ver recepción y cálculos de Python').click();
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.screenshot({path:'tmp/formulario-recepcion-automatica.png',fullPage:true});
 await page.getByRole('button',{name:'Cotizar con IA'}).click();
 await page.getByRole('status').filter({hasText:'RECOMENDADO:'}).waitFor();
 console.log('OK: sin controles de captura ni presets; recepción automática y pantalla funcionando con API real.');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
