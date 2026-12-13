// Lanzador local para la ThinkPad. Guardar junto a Ship-BA. Requiere Node 24.
// node ThinkPad.mjs              prueba de dispositivos, sin claves ni npm
// node ThinkPad.mjs --probar     valida las API con una consulta sintética
// node ThinkPad.mjs --iniciar    valida las API y abre el producto en modo de ensayo
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { parseEnv } from 'node:util';

const base = dirname(fileURLToPath(import.meta.url));
const root = [join(base, 'Ship-BA'), base, process.cwd(), join(process.cwd(), 'Ship-BA')]
  .find(p => existsSync(join(p, 'src/modules/eye-tracking/mediapipe-source.ts')));
if (!root) throw Error('Colocá ThinkPad.mjs junto a la carpeta Ship-BA.');
const read = file => readFileSync(join(root, file), 'utf8');
const load = file => import(pathToFileURL(join(root, file)).href);
const local = existsSync(join(root,'.env')) ? parseEnv(read('.env')) : {};
const required = ['LLM_API_KEY','LLM_MODEL','TYPESAFE_API_KEY'];
const missing = required.filter(k => !local[k]?.trim());
const packages = Object.keys({...JSON.parse(read('package.json')).dependencies, ...JSON.parse(read('package.json')).devDependencies});
const absent = packages.filter(name => !existsSync(join(root, 'node_modules', name, 'package.json')));
const host = '127.0.0.1';
const report = {
  config: missing.length ? 'Falta completar en Ship-BA/.env — ' + missing.join(', ') : 'Claves y modelo presentes. Validá las API antes de usar la app.',
  packages: absent.length ? 'Faltan ' + absent.length + ' paquetes. Ejecutá npm install dentro de Ship-BA.' : 'Dependencias directas presentes.'
};

// Copia independiente del detector actual, sin claves ni historial.
function diagnostics() {
  const imports = {'@mediapipe/tasks-vision':'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs'};
  const todo = new Set(['mediapipe-source.ts']);
  for (const name of todo) {
    const text = read('src/modules/eye-tracking/' + name);
    const js = stripTypeScriptTypes(text, {mode:'transform'}).replace(/(["'])\.\/([a-z0-9_-]+\.ts)\1/gi, (_,quote,dep)=>{
      todo.add(dep);
      return quote+'eyes/'+dep+quote;
    });
    imports['eyes/'+name] = 'data:text/javascript;base64,'+Buffer.from(js).toString('base64');
  }
  const output = join(base,'Prueba-ThinkPad.html');
  writeFileSync(output,page.replace('IMPORT_MAP',JSON.stringify({imports})), 'utf8');
  console.log('Abrí el archivo en Chrome → '+output);
}

// Los clientes reales del repo usan TypeScript con propiedades de constructor.
function enableTS() {
  const prefix = pathToFileURL(root).href + '/';
  registerHooks({load(url, context, next) {
    if (!url.startsWith(prefix) || !url.endsWith('.ts') || url.includes('/node_modules/')) return next(url,context);
    return {shortCircuit:true,format:'module',source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  }});
}
async function verify() {
  if (missing.length) throw Error(report.config);
  const llmUrl = local.LLM_BASE_URL || 'https://api.openai.com/v1';
  const jevUrl = local.TYPESAFE_BASE_URL || 'https://api.typesafe.ai';
  for (const address of [llmUrl,jevUrl]) {
    const u = new URL(address);
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) throw Error('Revisá las URL HTTPS de los proveedores.');
  }
  const timeout = (value,def) => Math.max(300,Math.min(10000, Number(value)||def));
  const llm = {provider:'openai',baseUrl:llmUrl,apiKey:local.LLM_API_KEY,model:local.LLM_MODEL,timeoutMs:timeout(local.LLM_TIMEOUT_MS,2800)};
  const desktop = {enabled:true,dryRun:true,decisionProvider:'jev',typesafeKey:local.TYPESAFE_API_KEY,typesafeBaseUrl:jevUrl,
    jevModel:local.JEV_MODEL || 'jev-latest',minConfidence:0.7,jevTimeoutMs:timeout(local.JEV_TIMEOUT_MS,2500)};
  const {suggestTexts} = await load('src/modules/communication/server/llm.ts');
  const {JevDecisionProvider} = await load('src/modules/desktop-execution/providers/jev-provider.ts');
  const jev = new JevDecisionProvider({apiKey:desktop.typesafeKey,baseUrl:jevUrl,model:desktop.jevModel,timeoutMs:desktop.jevTimeoutMs});
  const probe = async (name,check) => {
    const start = performance.now();
    try {
      if (!await check()) throw Error('unexpected');
      console.log(name+' respondió en '+Math.round(performance.now()-start)+' ms.');
      return true;
    } catch (e) {
      const reason = e.message?.match(/HTTP \d{3}/)?.[0] || (e.name === 'AbortError' ? 'tiempo agotado' : 'sin conexión o formato inesperado');
      console.error(name+' · '+reason);
      return false;
    }
  };
  const ok = await Promise.all([
    probe('LLM', async () => {
      const r = await suggestTexts({transcript:'¿Querés escuchar música?',turns:[],locale:'es-AR',localTime:'18:30',
        profile:{name:'Prueba',likes:[],dislikes:[],people:[],speakingStyle:'breve'}},llm);
      return r.provider === 'openai' && new Set(r.texts).size === 4;
    }),
    probe('Jev · elección',async () => {
      const choices = {music:'Abrir música',notes:'Abrir notas'};
      const d = await jev.choose({pedido:'Escuchar música'},'Elegí la acción solicitada.',choices);
      return d.answer === 'music' && Object.keys(choices).every(k=>Number.isFinite(d.probabilities?.[k]) && d.probabilities[k]>=0 && d.probabilities[k]<=1);
    }),
    probe('Jev · verificación',async () => {
      const p = await jev.yesNo({operacion:'Abrir el Bloc de notas'},'La operación abre una aplicación local.');
      return Number.isFinite(p) && p>=desktop.minConfidence && p<=1;
    })
  ]);
  if (!ok.every(Boolean)) throw Error('No se habilitó la sesión con IA. Revisá internet, las claves y el modelo.');
  return {llm,desktop};
}

async function startApp({llm,desktop}) {
  // Un solo origen de loopback. Se reutilizan las rutas originales sin publicar :8787 en la LAN.
  const {createServer: vite} = await load('node_modules/vite/dist/node/index.js');
  const {match,sendJson,HttpError} = await load('server/http.ts');
  const {communicationRoutes} = await load('src/modules/communication/server/routes.ts');
  const {createDesktopModule} = await load('src/modules/desktop-execution/routes.ts');
  const cfg = {llm,tts:{provider:'browser'},desktop:{...desktop,historyFile:join(base,'thinkpad-ensayo.jsonl')}};
  const mod = createDesktopModule(cfg);
  if (mod.provider.kind !== 'jev' || !mod.adapter.dryRun) throw Error('Configuración inesperada del escritorio.');
  const routes = [...communicationRoutes(cfg),...mod.routes];
  const port = 5173;
  const origin = 'http://'+host+':'+port;
  Object.assign(process.env,{VITE_GESTURE_SOURCE:'mediapipe',VITE_TRANSCRIBER:'webspeech',VITE_SHOW_HARNESS:'true',VITE_API_BASE:''});
  const app = await vite({root,configFile:false,server:{host,port,strictPort:true,cors:false},
    plugins:[{name:'thinkpad-local',configureServer(server) {
      server.middlewares.use(async (req,res,next)=>{
        if (req.headers.host !== host+':'+port || (req.headers.origin && req.headers.origin !== origin) ||
            (req.headers['sec-fetch-site'] && !['same-origin','none'].includes(req.headers['sec-fetch-site']))) {
          return sendJson(res,403,{error:'Solo se acepta la aplicación local'});
        }
        if (!req.url.startsWith('/api/')) return next();
        try {
          const url = new URL(req.url,origin);
          if (url.pathname === '/api/health' && req.method === 'GET') {
            return sendJson(res,200,{ok:true,platform:process.platform,providers:{llm:'openai',decision:'jev',tts:'browser',desktop:'dry_run'}});
          }
          if (req.method === 'POST' && req.headers.origin !== origin) return sendJson(res,403,{error:'Origen inválido'});
          for (const route of routes) {
            const params=match(route,req.method,url.pathname);
            if (params) return await route.handler(req,res,params,url);
          }
          sendJson(res,404,{error:'Ruta desconocida'});
        } catch (e) {
          if (!res.headersSent) sendJson(res,e instanceof HttpError ? e.status : 500,{error:'No se pudo completar la solicitud.'});
          else res.end();
        }
      });
    }}]});
  await app.listen();
  console.log('Abrí '+origin+' en Chrome. Cámara, voz e IA reales. Escritorio de ensayo, sin abrir aplicaciones.');
}

const page = String.raw`<!doctype html><html lang="es-AR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Prueba de equipo · Hablar con los ojos</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#10191d;color:#f5f4ea;font:17px/1.5 system-ui,sans-serif}
main{max-width:1120px;margin:auto;padding:5vh 4vw}h1{font-size:clamp(1.8rem,4vw,3.4rem);letter-spacing:-.045em;line-height:1.1;margin:12px 0 24px}
h2,p{margin:0 0 12px}h2{font-size:1.15rem}small,aside,p{color:#b9cbd0}small{letter-spacing:.13em;font-size:.78rem;font-weight:700}
.box{background:#1b292e;border:1px solid #385057;border-radius:18px;padding:22px}
.grid{display:grid;grid-template-columns:1.3fr 1fr;gap:16px}article{display:grid;gap:16px;align-content:start}
button{font:inherit;font-weight:650;background:#a4efd6;color:#132826;border:none;padding:12px 18px;border-radius:10px;cursor:pointer;margin:6px 6px 10px 0}
button:disabled{opacity:.55}button:focus-visible{outline:3px solid #fff;outline-offset:4px}
video{background:#081013;width:100%;aspect-ratio:4/3;display:block;object-fit:contain;transform:scaleX(-1);border-radius:10px}
label{display:grid;grid-template-columns:95px 1fr 46px;align-items:center;text-align:left;gap:10px;font-size:14px;margin-top:6px;font-variant-numeric:tabular-nums}
progress{width:100%;accent-color:#a4efd6}
output{display:block;font-variant-numeric:tabular-nums;margin-top:8px;color:#a4efd6}aside{font-size:.93rem;margin-top:16px}code{color:#ffd48d;overflow-wrap:anywhere}
@media(max-width:760px){.grid{grid-template-columns:1fr}}
</style>
<script type="importmap">IMPORT_MAP</script>
</head><body><main>
<small>HABLAR CON LOS OJOS &nbsp; / &nbsp; THINKPAD T14s GEN 4</small>
<h1>Probá el equipo antes de empezar</h1>
<div class="grid"><section class="box">
<h2>Mirada y parpadeo</h2>
<div id="preview"><video muted playsinline></video></div>
<button id="camera">Probar cámara</button><button id="stop" disabled>Detener</button>
<p>Abrí el obturador de la cámara. Mirá a los lados y hacia arriba. Volvé al centro entre gestos y probá un parpadeo largo.</p>
<output id="fps">Objetivo de la prueba · 25 cuadros/s con rostro</output>
<output id="average"></output>
<label>Horizontal <progress id="h" max="2" value="1"></progress><span id="hn">0.00</span></label>
<label>Arriba <progress id="u" max="1" value="0"></progress><span id="un">0.00</span></label>
<label>Párpados <progress id="b" max="1" value="0"></progress><span id="bn">0.00</span></label>
<output id="signal"></output><output id="gesture"></output>
</section><article>
<section class="box"><h2>Conexión y proveedores</h2>
<p>Esta prueba usa la cámara y el detector del proyecto sin enviar el video al servidor.</p>
<output id="network">Comprobando acceso a MediaPipe…</output>
<aside>La prueba de cámara descarga el modelo. Para validar las API, usá <code>node ThinkPad.mjs --probar</code> en la terminal. Esta página no lee las claves.</aside></section>
<section class="box"><h2>Audio en español</h2><button id="talk">Escuchar voz</button><button id="listen">Probar micrófono</button>
<output id="voice"></output><output id="mic"></output>
<aside>La prueba de micrófono usa reconocimiento de Chrome, que puede enviar audio a su proveedor. Usá una frase de prueba.</aside></section>
<section class="box"><h2>Arranque con internet</h2><p>Detené la cámara antes de abrir la aplicación. En otra terminal, junto a la carpeta Ship-BA, ejecutá</p>
<code>node ThinkPad.mjs --iniciar</code><aside>Hace tres consultas de prueba a los proveedores configurados. El escritorio queda simulado.</aside></section>
</article></div></main>
<script type="module">
const $=id=>document.getElementById(id);
const show=(id,s)=>$(id).textContent=s;
import('@mediapipe/tasks-vision').then(m=>{
  show('network',m.FaceLandmarker?'Biblioteca de visión disponible.':'Biblioteca incompatible.');
}).catch(()=>show('network','No se pudo cargar MediaPipe desde internet.'));
let source=null, rec=null;
function stop(){
  source?.stop(); source=null; $('camera').disabled=false; $('stop').disabled=true;
  bars(0,0,0);
  show('fps','Cámara detenida.'); show('signal',''); show('gesture','');
}
function bars(h,u,b){
  $('h').value=h+1;$('u').value=u;$('b').value=b;
  show('hn',h.toFixed(2));show('un',u.toFixed(2));show('bn',b.toFixed(2));
}
$('stop').onclick=stop;
window.addEventListener('pagehide',()=>{stop();rec?.abort();speechSynthesis.cancel()});
$('camera').onclick=async()=>{
  $('camera').disabled=true; show('fps','Cargando el modelo y la cámara…');show('average','');
  try {
    const {MediaPipeGestureSource}=await import('eyes/mediapipe-source.ts');
    const s=source=new MediaPipeGestureSource();
    $('preview').replaceChildren(s.video);
    let since=0, frames=0, face=0, last=-1, update=0;
    let measureAt=0,total=0,valid=0,finished=false;
    s.onFeatures(f=>{
      const frame=s.video.getVideoPlaybackQuality?.().totalVideoFrames || s.video.currentTime;
      if(s!==source || frame===last) return;
      last=frame;
      const now=performance.now();
      if(!since){since=now;measureAt=now+3000}
      frames++; if(f.facePresent)face++;
      if(now>=measureAt && !finished){
        total++;if(f.facePresent)valid++;
        const seconds=(now-measureAt)/1000;
        if(seconds>=30){
          finished=true;
          show('average','Promedio de 30 s · '+(total/seconds).toFixed(1)+' cuadros/s · '+(valid/seconds).toFixed(1)+' con rostro');
        }else if(now-update>180) show('average','Midiendo · '+Math.floor(seconds)+' de 30 s');
      }
      if(now-update>180){
        bars(f.horizontal,f.up,f.blink);
        show('signal',f.facePresent?'Rostro detectado.':'No se detecta el rostro.');
        update=now;
      }
      if(now-since>=3000){
        const fps=frames*1000/(now-since), good=face*1000/(now-since);
        show('fps','Últimos 3 s · '+fps.toFixed(1)+' cuadros/s · '+good.toFixed(1)+' con rostro');
        since=now;frames=face=0;
      }
    });
    s.subscribe(e=>{if(e.type==='GESTURE')show('gesture','Último gesto · '+({LEFT:'Izquierda',RIGHT:'Derecha',UP:'Arriba',BLINK_LONG:'Parpadeo largo'})[e.gesture])});
    await s.start(); if(source!==s){s.stop();return}
    $('stop').disabled=false;show('fps','Midiendo durante 3 segundos…');
  }catch(e){
    stop();show('fps','No arrancó la cámara. Revisá el permiso, la conexión y la aceleración gráfica. '+e.name);
  }
};
const voices=()=>speechSynthesis.getVoices().filter(v=>v.lang.startsWith('es'));
function voiceStatus(){
  show('voice',voices().some(v=>v.localService)?'Voz local en español disponible.':voices().length?'Hay voz en español, requiere conexión.':'Chrome aún no informó una voz en español.');
}
speechSynthesis.onvoiceschanged=voiceStatus;voiceStatus();
$('talk').onclick=()=>{
  const u=new SpeechSynthesisUtterance('Hola, esta es una prueba de voz en español.');
  const v=voices().find(v=>v.localService)||voices().find(v=>v.lang==='es-AR')||voices()[0];
  u.lang=v?.lang||'es-AR';if(v)u.voice=v;
  u.onend=()=>show('voice','Finalizó la reproducción. '+(v?v.name:'Voz predeterminada.'));
  u.onerror=e=>show('voice','No se pudo reproducir la voz. '+e.error);
  speechSynthesis.cancel();speechSynthesis.speak(u);
};
$('listen').onclick=()=>{
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Recognition){show('mic','Abrí esta página en Chrome.');return}
  speechSynthesis.cancel();rec=new Recognition();rec.lang='es-AR';rec.continuous=false;
  let result=false; $('listen').disabled=true; $('talk').disabled=true;
  show('mic','Decí “prueba de sonido”.');
  rec.onresult=e=>{result=true;show('mic','Chrome escuchó “'+e.results[0][0].transcript+'”.')};
  rec.onerror=e=>{result=true;show('mic','No se pudo reconocer la voz. '+e.error)};
  rec.onend=()=>{if(!result)show('mic','No se reconoció una frase.');$('listen').disabled=false;$('talk').disabled=false};
  try{rec.start()}catch{rec.onend()}
};
</script></body></html>`;

async function main(){
  console.log(report.config+'\n'+report.packages);
  const mode=process.argv[2];
  if(!mode) return diagnostics();
  if (!['--probar','--iniciar'].includes(mode)) throw Error('Usá --probar o --iniciar, o sin argumentos para los dispositivos.');
  if(mode==='--iniciar' && absent.length) throw Error('Faltan dependencias. El diagnóstico de dispositivos funciona sin npm.');
  enableTS();
  const settings=await verify();
  if(mode==='--iniciar') await startApp(settings);
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
