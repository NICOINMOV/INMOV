/* INMOV sin internet: guarda lo leído en el teléfono y sube los cambios cuando vuelve la conexión.
   Usa CFG, D, vista, $, iso, esc, clp, toast, abrir, cerrar, cargar, pintar y cli, definidos en index.html. */
var K_COLA='inmov_cola',K_VER='inmov_ver_';
var LECTURAS=['datos','semana','resumen','opciones','anamnesis','mesos'];
/* Si el envío quedó sin respuesta, estas acciones se pueden repetir sin duplicar nada */
var REPETIBLES=['sesion','deshacer','mover','quitarMover','estado','editarAnamnesis','noTocaba','diaLibre','quitarDiaLibre'];
var SIN_RED=false,LENTO=false,subiendo=null,esperas={};

function jget(k,d){try{return JSON.parse(localStorage.getItem(k))||d}catch(e){return d}}
function cola(){return jget(K_COLA,[])}
function ponerCola(c){localStorage.setItem(K_COLA,JSON.stringify(c));pintaEstado()}
function cambiaOp(uid,x){ponerCola(cola().map(function(o){if(o.uid===uid)for(var k in x)o[k]=x[k];return o}))}
function sacaOp(uid){ponerCola(cola().filter(function(o){return o.uid!==uid}))}

/* ---------- Envío directo ---------- */
function pedir(body,ms){
  var b={},k;for(k in body)b[k]=body[k];b.k=CFG.k;
  if(navigator.onLine===false){var s=new Error('Sin internet');s.red=1;s.noSalio=1;return Promise.reject(s)}
  var c=window.AbortController?new AbortController():null,t=c&&setTimeout(function(){c.abort()},ms||60000);
  return fetch(CFG.u,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(b),signal:c?c.signal:undefined})
    .then(function(r){var st=r.status,u=String(r.url||'').split('/')[2]||'';
      return r.text().then(function(x){try{return JSON.parse(x)}catch(e){throw new Error('Google no devolvió datos (HTTP '+st+' '+u+')')}})})
    .then(function(j){clearTimeout(t);if(!j.ok){var e=new Error(j.error);e.detalle='El script respondió: '+j.error;if(/lock|timeout|time out|too many|demasiad|servic/i.test(j.error))e.red=1;throw e}SIN_RED=false;LENTO=false;return j.data},
      function(x){clearTimeout(t);LENTO=!!x&&x.name==='AbortError';SIN_RED=!LENTO;var e=new Error('Sin internet');e.red=1;
        e.detalle=x&&x.name==='AbortError'?'Google tardó demasiado en responder':String(x&&x.message||x);throw e})}

/* ---------- Copia de lo leído ---------- */
function llave(b){return K_VER+b.a+(b.a==='datos'||b.a==='semana'?'_'+b.fecha:b.a==='resumen'?'_'+b.mes:b.id?'_'+b.id:'')}
function copiaDe(b){var x=jget(llave(b),null);return x?x.d:null}
function guardaCopia(b,d){
  var v=JSON.stringify({t:Date.now(),d:d});
  for(var i=0;i<30;i++){try{localStorage.setItem(llave(b),v);return}catch(e){if(!borraMasAntigua())return}}}
function borraMasAntigua(){
  var peor=null,t=Infinity;
  for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k.indexOf(K_VER)!==0)continue;var x=jget(k,{t:0});if(x.t<t){t=x.t;peor=k}}
  if(peor)localStorage.removeItem(peor);return !!peor}
function limpiaCopias(){
  var ahora=Date.now();
  for(var i=localStorage.length-1;i>=0;i--){var k=localStorage.key(i);if(k&&k.indexOf(K_VER)===0&&ahora-jget(k,{t:0}).t>45*864e5)localStorage.removeItem(k)}}

/* Efecto de un cambio sobre los datos de un día */
function aplicarOp(x,fechaVista,d){
  var c=d.clientes.filter(function(c){return c.id===x.id})[0],mismo=x.fecha===fechaVista;
  if(x.a==='sesion'&&mismo&&c)c.hoy=x.estado.split('|')[0];
  if(x.a==='deshacer'&&mismo&&c)c.hoy='';
  if(x.a==='mover'&&mismo&&c){c.movidaA=x.nueva;c.movidaHora=x.hora}
  if(x.a==='quitarMover'&&mismo&&c)c.movidaA='';
  if(x.a==='estado'&&c)c.estado=x.estado;
  if(x.a==='diaLibre'&&mismo)d.diaLibre=x.motivo;
  if(x.a==='quitarDiaLibre'&&mismo)d.diaLibre=''}
/* Muestra los cambios por subir encima de los datos guardados */
function conPendientes(b,d){
  if(b.a!=='datos'||!d||!d.clientes)return d;
  cola().forEach(function(o){if(!o.error)aplicarOp(o.body,b.fecha,d)});
  return d}
/* Un cambio ya subido también se anota en las copias, por si se corta internet antes de actualizar */
function anotaEnCopias(x){
  var pre=K_VER+'datos_';
  for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k.indexOf(pre)!==0)continue;
    var g=jget(k,null);if(!g||!g.d||!g.d.clientes)continue;aplicarOp(x,k.slice(pre.length),g.d);
    try{localStorage.setItem(k,JSON.stringify(g))}catch(e){}}}

/* ---------- api(): la única puerta de la app ---------- */
function api(body){
  if(body.a==='ping')return pedir(body,20000);
  if(LECTURAS.indexOf(body.a)>=0){
    var guardada=copiaDe(body);
    return pedir(body,guardada?45000:90000).then(function(d){guardaCopia(body,d);pintaEstado();return conPendientes(body,JSON.parse(JSON.stringify(d)))})
      .catch(function(e){pintaEstado();if(!e.red)throw e;
        if(guardada){var d=conPendientes(body,guardada);if(d&&typeof d==='object')d._guardado=1;return d}
        throw new Error(body.a==='mesos'?'Para buscar el MESO necesitas internet':'Sin internet y no hay una copia guardada de esta pantalla')})}
  return escribirOp(body)}

/* Deshacer algo que todavía no se ha subido: basta con quitarlo de la cola */
function anulaPendiente(b){
  var par={deshacer:'sesion',quitarMover:'mover',quitarDiaLibre:'diaLibre'}[b.a];if(!par)return false;
  var c=cola(),o=c.filter(function(o){return o.body.a===par&&o.body.fecha===b.fecha&&o.body.id===b.id&&!o.intentado})[0];
  if(!o)return false;
  sacaOp(o.uid);resolver(o.uid,{pendiente:true});return true}

function escribirOp(body){
  if(anulaPendiente(body))return Promise.resolve({anulado:true});
  var copiaBody=JSON.parse(JSON.stringify(body));delete copiaBody.k;
  var op={uid:Date.now()+'-'+Math.random().toString(36).slice(2,7),ts:Date.now(),body:copiaBody,nombre:nombreDe(body)};
  try{ponerCola(cola().concat([op]))}catch(e){return Promise.reject(new Error('No hay espacio en el teléfono para guardar'))}
  if(body.a==='editarAnamnesis')guardaCopia({a:'anamnesis',id:body.id},body.datos);
  return new Promise(function(ok,mal){esperas[op.uid]={ok:ok,mal:mal};subir()})}

function resolver(uid,v){var e=esperas[uid];if(e){delete esperas[uid];e.ok(v)}}
function resolverTodas(){Object.keys(esperas).forEach(function(u){resolver(u,{pendiente:true})})}

/* ¿Llegó el intento anterior? Se comprueba mirando la planilla */
function yaEsta(b){
  if(['sesion','deshacer','mover','quitarMover','diaLibre','quitarDiaLibre'].indexOf(b.a)<0)return Promise.resolve(false);
  return pedir({a:'datos',fecha:b.fecha}).then(function(d){
    var c=d.clientes.filter(function(c){return c.id===b.id})[0];
    if(b.a==='sesion')return !!c&&c.hoy===b.estado.split('|')[0];
    if(b.a==='deshacer')return !!c&&!c.hoy;
    if(b.a==='mover')return !!c&&c.movidaA===b.nueva;
    if(b.a==='quitarMover')return !!c&&!c.movidaA;
    if(b.a==='diaLibre')return !!d.diaLibre;
    return !d.diaLibre})}

function subir(){
  if(subiendo)return subiendo;
  if(!CFG.u||!CFG.k)return Promise.resolve();
  var subidos=0,saltados={};
  function trabado(o,e){
    cambiaOp(o.uid,{aviso:e.detalle||e.message});
    /* Solo se salta una asistencia: las demás acciones mantienen el orden */
    if(o.body.a!=='sesion'||navigator.onLine===false||/Clave/.test(e.message))throw e;
    saltados[o.uid]=o.body.id;return paso()}
  function paso(){
    var frenados={},o=cola().filter(function(o){
      if(o.error||o.dudoso)return false;
      if(saltados[o.uid]){frenados[saltados[o.uid]]=1;return false}
      /* Tras un salto solo siguen asistencias de otras personas */
      if(Object.keys(saltados).length&&(o.body.a!=='sesion'||frenados[o.body.id]))return false;
      return true})[0];
    if(!o)return Promise.resolve();
    /* Pagos, extensiones, clientes y bloques nuevos: si no sabemos si llegaron, decides tú */
    if(o.intentado&&REPETIBLES.indexOf(o.body.a)<0){cambiaOp(o.uid,{dudoso:1});return paso()}
    var antes=o.intentado?yaEsta(o.body):Promise.resolve(false);
    return antes.then(function(hecho){
      if(hecho){sacaOp(o.uid);anotaEnCopias(o.body);resolver(o.uid,{pendiente:true});subidos++;return paso()}
      if(navigator.onLine===false){var s=new Error('Sin internet');s.red=1;throw s}
      /* Antes de un envío que no se puede repetir, se confirma que hay salida a internet */
      var listo=REPETIBLES.indexOf(o.body.a)<0?pedir({a:'ping'},20000):Promise.resolve();
      return listo.then(function(){cambiaOp(o.uid,{intentado:1});return enviarOp(o)})},
      function(e){return trabado(o,e)})}
  function enviarOp(o){
      var directo=!!esperas[o.uid];
      return pedir(o.body,90000).then(function(r){anotaEnCopias(o.body);sacaOp(o.uid);subidos++;resolver(o.uid,r);return paso()},function(e){
        if(e.noSalio)cambiaOp(o.uid,{intentado:0});
        if(/Clave/.test(e.message)){cambiaOp(o.uid,{intentado:0});if(window.pantallaConf)pantallaConf('La clave cambió. Ingresa la nueva. Tus cambios siguen guardados.');throw e}
        if(e.red){if(!e.noSalio&&REPETIBLES.indexOf(o.body.a)<0)cambiaOp(o.uid,{dudoso:1});return trabado(o,e)}
        if(directo){sacaOp(o.uid);var w=esperas[o.uid];delete esperas[o.uid];w.mal(e)}
        else{cambiaOp(o.uid,{error:e.message,intentado:0});toast('Un cambio no se pudo subir. Toca el aviso para revisarlo.',4000)}
        return paso()})}
  subiendo=paso().catch(function(){}).then(function(){
    var habiaEspera=Object.keys(esperas).length;resolverTodas();subiendo=null;pintaEstado();
    if(subidos&&!habiaEspera&&$('main')&&(vista==='hoy'||vista==='pag'||vista==='ale'))cargar()});
  return subiendo}

/* ---------- Aviso y revisión ---------- */
function nombreDe(b){
  var n={sesion:'Asistencia',deshacer:'Deshacer asistencia',mover:'Cambio de día',quitarMover:'Quitar cambio de día',pago:'Pago',estado:'Cambio de estado',extender:'Extender plazo',noTocaba:'No tocaba',diaLibre:'Día sin clases',quitarDiaLibre:'Quitar día sin clases',nuevo:'Cliente nuevo',editarAnamnesis:'Anamnesis',nuevoMeso:'Nuevo MESO'}[b.a]||b.a;
  var q='';
  try{
    if(b.a==='nuevo'||b.a==='editarAnamnesis')q=b.datos.personas.map(function(p){return p.nombre+' '+p.apellido}).join(' y ');
    else if(D){var c=D.clientes.filter(function(x){return x.id===b.id})[0]||D.pagadores.filter(function(x){return x.id===b.pagador})[0];q=c?c.nombre:''}
  }catch(e){}
  return [n,q,b.monto?'$'+b.monto:'',b.fecha||b.fechaPago||''].filter(Boolean).join(' · ')}

function pintaEstado(){
  var e=$('sync');if(!e)return;
  var c=cola(),rev=c.filter(function(o){return o.error||o.dudoso}).length,n=c.length-rev,p=[];
  var sin=SIN_RED||navigator.onLine===false;
  var lento=!sin&&LENTO;
  if(sin)p.push('Sin internet');
  if(lento)p.push('Google está lento');
  if(n)p.push(n+(n===1?' cambio guardado':' cambios guardados')+' por subir');
  else if(sin||lento)p.push('ves lo guardado');
  if(rev)p.push(rev+' por revisar');
  e.textContent=p.join(' · ');e.className=p.length?(rev?'on rev':'on'):''}

function verPendientes(){
  var c=cola(),h='<h3>Cambios guardados en el teléfono</h3>';
  if(!c.length)h+='<p>No hay nada por subir.</p>';
  c.forEach(function(o){
    h+='<div class="cli"><div class="nm">'+esc(o.nombre)+'</div><div class="sub">'+
      (o.dudoso?'<b style="color:var(--r)">No sé si llegó.</b> Revisa en la planilla antes de reenviar, para no duplicarlo.':o.error?'<b style="color:var(--r)">'+esc(o.error)+'</b>':o.aviso?'Aún no se confirma. <b>'+esc(o.aviso)+'</b>':'Se sube solo cuando haya internet.')+'</div><div class="acts">'+
      (o.dudoso||o.error?'<button class="pri" onclick="reenviar(\''+o.uid+'\')">Reenviar</button>':'')+
      '<button onclick="descartar(\''+o.uid+'\')">'+(o.dudoso?'Ya está, quitar':'Descartar')+'</button></div></div>'});
  h+='<button class="big" onclick="cerrar();subir().then(cargar)">Subir ahora</button><button class="sec" onclick="cerrar()">Cerrar</button>';
  abrir(h)}
function reenviar(uid){if(!confirm('¿Enviar de nuevo? Si ya estaba en la planilla quedará repetido.'))return;cambiaOp(uid,{dudoso:0,error:'',intentado:0});cerrar();subir().then(cargar)}
function descartar(uid){if(!confirm('¿Quitar este cambio del teléfono? No se enviará.'))return;sacaOp(uid);verPendientes();cargar()}

/* Deja listos los próximos días para usarlos sin internet */
var preparado=0;
function preparar(){
  if(Date.now()-preparado<6*36e5||navigator.onLine===false)return;preparado=Date.now();
  var pasos=[];
  for(var i=-1;i<=6;i++){if(!i)continue;var f=new Date();f.setDate(f.getDate()+i);pasos.push({a:'datos',fecha:iso(f)})}
  pasos.push({a:'semana',fecha:iso(new Date())},{a:'opciones'});
  pasos.reduce(function(p,b){return p.then(function(){return pedir(b).then(function(d){guardaCopia(b,d)})})},Promise.resolve()).catch(function(){preparado=0})}

window.addEventListener('online',function(){SIN_RED=false;LENTO=false;pintaEstado();subir()});
window.addEventListener('offline',pintaEstado);
document.addEventListener('visibilitychange',function(){if(!document.hidden)subir()});
setInterval(function(){if(!document.hidden&&cola().some(function(o){return !o.error&&!o.dudoso}))subir()},30000);
limpiaCopias();
