const {chromium}=require('C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1026-487-0_26.1026.487.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright');
const assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1100,height:900},permissions:['camera']});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let analyzed=0;let lastAnalysis;
 page.on('response',r=>{if(r.url().includes('/estacion/en-vivo/analizar') && r.status()===200)analyzed++;});
 const login=await page.request.post('http://localhost:5173/api/auth/login',{data:{email:'appprueba695@gmail.com',password:'Cliente123!'}});
 assert.equal(login.status(),200);
 const auth=await login.json();
 const catalog=await(await page.request.get('http://localhost:5173/api/mapas/catalogo',{headers:{Authorization:'Bearer '+auth.accessToken}})).json();
 await page.goto('http://localhost:5173/app/nuevo');
 for(const place of [catalog.lugares[0],catalog.lugares[10]]){
  await page.getByPlaceholder('Busca colonia, plaza, escuela\u2026').first().fill(place.nombre);
  await page.getByRole('button').filter({has:page.getByText(place.nombre,{exact:true})}).click();
 }
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('video')).some(v=>v.readyState>=2 && v.videoWidth>0),{},{timeout:25000});
 const metadata=await page.evaluate(()=>Array.from(document.querySelectorAll('video')).map(v=>({width:v.videoWidth,height:v.videoHeight,label:v.srcObject?.getVideoTracks()[0]?.label})));
 const analysisResponse=await page.waitForResponse(r=>r.url().includes('/estacion/en-vivo/analizar') && r.status()===200,{timeout:20000}); lastAnalysis=await analysisResponse.json();
 assert.ok(analyzed>=1);assert.equal(lastAnalysis.calibrada,false);
 assert.ok(await page.getByText('Segunda c\u00e1mara pendiente',{exact:true}).count());
 await page.evaluate(()=>{window.__cameraTracks=Array.from(document.querySelectorAll('video')).flatMap(v=>v.srcObject?.getTracks()||[])});
 await page.getByRole('button',{name:'',exact:true}).first().count();
 console.log(JSON.stringify({videoReal:metadata,cuadrosAnalizados:analyzed,unidad:lastAnalysis.unidad,contornoEnEscena:lastAnalysis.detectado,errores:errors.filter(e=>!e.includes('_leaflet_pos'))}));
 await page.goto('http://localhost:5173/app');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
