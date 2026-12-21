import * as pdfjs from './pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', import.meta.url).href;
const ASSETS = new URL('./', import.meta.url).href;
const API = 'https://apisec.secauxiliar.com.br/prestadores_adm/';
const $ = id => document.getElementById(id);
const labels = {RECEBIDO:'Recebido',CONFERIDO:'Conferido',BAIXADO:'Baixado'};
const msg = (id, text='', kind='') => {
  const el=$(id); el.textContent=text; el.className='notice '+kind; el.hidden=!text;
};
const fmt = s => {
  if (!s) return '—';
  const match=String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  return match ? match[3]+'/'+match[2]+'/'+match[1]+(match[4]?' '+match[4]+':'+match[5]:'') : String(s);
};
async function request(file, options={}) {
  const response=await fetch(API+file,{credentials:'include',cache:'no-store',...options});
  if(!response.ok) {
    let data; try{data=await response.json();}catch{}
    throw new Error(data?.error||data?.msg||(response.status===401?'Sessão expirada. Entre novamente no portal.':'Falha HTTP '+response.status));
  }
  return response;
}
async function getJSON(file,options){
  const r=await request(file,options), data=await r.json();
  if(!data.ok)throw new Error(data.error||data.msg||'Falha na operação.');
  return data;
}
let listPage=1,listToken=0,listData=null;
function el(tag, text, cls) {const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
async function loadList(page=1, success=''){
  const token=++listToken;
  msg('listMsg','Carregando pedidos…');
  $('refresh').disabled=true;
  const params=new URLSearchParams({status:$('status').value,unidade:$('unit').value,inicio:$('start').value,fim:$('end').value,pagina:String(page)});
  try {
    const data=await getJSON('pagamentos_list.php?'+params);
    if(token!==listToken)return;
    listData=data;listPage=data.pagina;
    const unit=$('unit').value;
    $('unit').replaceChildren(new Option('Todas as unidades',''),...data.unidades.map(u=>new Option(u,u)));
    $('unit').value=unit;
    for(const [k,v] of Object.entries(data.contadores))if($('count-'+k))$('count-'+k).textContent=v;
    document.querySelectorAll('.metric').forEach(b=>{b.classList.toggle('active',b.dataset.status===$('status').value);b.setAttribute('aria-pressed',b.dataset.status===$('status').value);});
    $('rows').replaceChildren();
    for(const row of data.pedidos){
      const tr=el('tr');
      tr.append(el('td',row.unidade),el('td',fmt(row.data_arquivo||row.data_importacao)));
      const name=el('td',row.nome_arquivo,'file');name.title=row.nome_arquivo;tr.append(name,el('td',String(row.paginas),'center'));
      const td=el('td');td.append(el('span',labels[row.status]||row.status,'tag '+row.status));tr.append(td,el('td',fmt(row.data_conferido)));
      const action=el('td'), b=el('button',row.status==='RECEBIDO'?'Conferir':'Visualizar',row.status==='RECEBIDO'?'primary':'');
      b.addEventListener('click',()=>openRow(row));action.append(b);tr.append(action);$('rows').append(tr);
    }
    if(!data.pedidos.length){const tr=el('tr'),td=el('td','Nenhum pedido encontrado para os filtros selecionados.','center muted');td.colSpan=7;tr.append(td);$('rows').append(tr);}
    $('range').textContent=data.total?((data.pagina-1)*data.por_pagina+1)+'–'+Math.min(data.pagina*data.por_pagina,data.total)+' de '+data.total:'0 pedidos';
    $('prevList').disabled=data.pagina<=1;$('nextList').disabled=data.pagina*data.por_pagina>=data.total;
    msg('listMsg',success,success?'ok':'');
  } catch(e) {
    if(token===listToken){$('rows').replaceChildren();$('range').textContent='';$('prevList').disabled=$('nextList').disabled=true;msg('listMsg',e.message,'error');}
  } finally{if(token===listToken)$('refresh').disabled=false;}
}
$('filters').addEventListener('submit',e=>{e.preventDefault();loadList();});
$('refresh').onclick=()=>loadList(listPage);
$('clear').onclick=()=>{$('filters').reset();loadList();};
$('prevList').onclick=()=>loadList(listPage-1);
$('nextList').onclick=()=>loadList(listPage+1);
document.querySelectorAll('.metric').forEach(b=>b.onclick=()=>{$('status').value=b.dataset.status;loadList();});

let state=null,openToken=0;
const canvas=$('drawCanvas'), ctx=canvas.getContext('2d');
function editable(){return state?.row.status==='RECEBIDO';}
function dirty(){return editable()&&(state.angles.size||state.marks.size>0||$('notes').value!==(state.row.observacao||''));}
function invalidate(){if(state)state.cached=null;}
function updateControls(){
  if(!state)return;
  const busy=state.busy||state.rendering||!state.pdf;
  document.querySelectorAll('[data-tool]').forEach(b=>{
    b.disabled=busy||(!editable()&&b.dataset.tool!=='hand');b.classList.toggle('active',b.dataset.tool===state.tool);
  });
  $('undo').disabled=busy||!editable()||!(state.history.get(state.page)?.length);
  $('prevPage').disabled=busy||state.page<=1;$('nextPage').disabled=busy||!state.pdf||state.page>=state.pdf.numPages;
  for(const id of ['left90','right90','fit','fitWidth','zoomIn','zoomOut','download'])$(id).disabled=busy;
  $('finalize').disabled=busy||!editable();$('finalize').hidden=!editable();
  $('notes').disabled=state.busy||!editable();$('closeViewer').disabled=state.busy;
  $('pageLabel').textContent=state.pdf?'Página '+state.page+' de '+state.pdf.numPages:'—';
  $('zoomLabel').textContent=state.scale?Math.round(state.scale*100)+'%':'—';
  canvas.dataset.tool=editable()&&!busy?state.tool:'hand';
}
async function openRow(row){
  if(state)return;
  const token=++openToken;
  state={row,page:1,pdf:null,raw:null,baseHash:'',angles:new Map(),marks:new Map(),history:new Map(),tool:row.status==='RECEBIDO'?'pen':'hand',scale:0,fit:'page',busy:false,rendering:false,drag:null,cached:null};
  $('lista').hidden=true;$('viewer').hidden=false;$('paper').hidden=true;$('loadingPdf').hidden=false;$('loadingPdf').textContent='Abrindo PDF…';
  $('vtitle').textContent='Unidade '+row.unidade+' · '+(labels[row.status]||row.status);
  $('vfile').textContent=row.nome_arquivo+' · '+fmt(row.data_arquivo||row.data_importacao);
  $('notes').value=row.observacao||'';$('editHint').textContent=editable()?'A rotação e as marcações serão gravadas no mesmo PDF ao finalizar.':'Somente consulta. O giro é temporário.';
  msg('viewerMsg');updateControls();
  try {
    const r=await request('pagamentos_pdf.php?id='+encodeURIComponent(row.id));
    const sha=r.headers.get('X-PGTO-PDF-SHA256');
    const raw=new Uint8Array(await r.arrayBuffer());
    if(token!==openToken||!state)return;
    if(!/^[a-f0-9]{64}$/.test(sha||''))throw new Error('Não foi possível identificar a versão do PDF. Verifique o cabeçalho da API.');
    state.raw=raw; state.baseHash=sha;
    const loading=pdfjs.getDocument({data:raw.slice(),isEvalSupported:false,cMapUrl:ASSETS+'cmaps/',cMapPacked:true,standardFontDataUrl:ASSETS+'standard_fonts/',wasmUrl:ASSETS+'wasm/',useWorkerFetch:true});
    state.loading=loading;
    const doc=await loading.promise;
    if(token!==openToken||!state){await doc.destroy();return;}
    state.pdf=doc;
    if(!window.PDFLib)throw new Error('Biblioteca de edição do PDF não carregada.');
    await renderPage();
  }catch(e){if(token===openToken&&state){$('loadingPdf').textContent='PDF indisponível.';msg('viewerMsg',e.message,'error');state.pdf=null;updateControls();}}
}
async function renderPage(){
  const s=state;if(!s||!s.pdf||s.rendering)return;
  s.rendering=true;updateControls();
  try{
    const page=await s.pdf.getPage(s.page);
    const rotation=(page.rotate+(s.angles.get(s.page)||0))%360;
    const base=page.getViewport({scale:1,rotation});
    if(s.fit||!s.scale){
      const widthScale=($('paperScroll').clientWidth-44)/base.width;
      const heightScale=($('paperScroll').clientHeight-44)/base.height;
      s.scale=Math.max(.2,Math.min(3,widthScale,s.fit==='page'?heightScale:3));
    }
    const vp=page.getViewport({scale:s.scale,rotation});
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const w=Math.max(1,Math.ceil(vp.width)),h=Math.max(1,Math.ceil(vp.height));
    const pdfCanvas=$('pdfCanvas');
    for(const c of [pdfCanvas,canvas]){c.width=Math.ceil(w*dpr);c.height=Math.ceil(h*dpr);c.style.width=w+'px';c.style.height=h+'px';}
    s.view={base,vp,w,h,dpr};
    $('paper').hidden=false;$('loadingPdf').hidden=true;
    const renderTask=page.render({canvas:pdfCanvas,canvasContext:pdfCanvas.getContext('2d'),viewport:vp,transform:dpr===1?null:[dpr,0,0,dpr,0,0]});
    s.renderTask=renderTask;
    await renderTask.promise;
    if(state!==s)return;
    redraw();
  }catch(e){if(state===s){$('paper').hidden=true;$('loadingPdf').hidden=false;$('loadingPdf').textContent='Falha na renderização.';msg('viewerMsg',e.message,'error');s.pdf=null;}}
  finally{if(state===s){s.rendering=false;updateControls();}}
}
function marks(){return state.marks.get(state.page)||[];}
function pushHistory(){
  const p=state.page, history=state.history.get(p)||[];
  history.push(structuredClone(marks()));if(history.length>100)history.shift();state.history.set(p,history);
}
function setMarks(m){
  if(m.length)state.marks.set(state.page,m);else state.marks.delete(state.page);
  invalidate();redraw();updateControls();
}
function paint(mark){
  if(mark.points.length<2)return;
  const {w,h,base}=state.view;
  ctx.beginPath();ctx.strokeStyle=mark.kind==='highlight'?'rgba(255,210,0,.32)':'#d82020';
  ctx.lineWidth=(mark.kind==='highlight'?12:2.5)*w/base.width;
  ctx.lineCap='round';ctx.lineJoin='round';
  for(let i=0;i<mark.points.length;i++){const p=mark.points[i];if(i===0)ctx.moveTo(p.x*w,p.y*h);else ctx.lineTo(p.x*w,p.y*h);}
  ctx.stroke();
}
function redraw(){
  if(!state?.view)return;const {w,h,dpr}=state.view;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  marks().forEach(paint);if(state.drag?.mark)paint(state.drag.mark);
}
function point(e){
  const r=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};
}
function distance(p,a,b){
  const {w,h}=state.view;const px=p.x*w,py=p.y*h,ax=a.x*w,ay=a.y*h,bx=b.x*w,by=b.y*h;
  const dx=bx-ax,dy=by-ay;const t=Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(px-ax-t*dx,py-ay-t*dy);
}
function erase(p){
  const ms=marks();const i=ms.findLastIndex(m=>m.points.some((a,j)=>j>0&&distance(p,m.points[j-1],a)<(m.kind==='highlight'?14:10)));
  if(i>=0){if(!state.drag.erased){pushHistory();state.drag.erased=true;}setMarks(ms.filter((_,j)=>i!==j));}
}
canvas.addEventListener('pointerdown',e=>{
  if(!editable()||!state.pdf||state.busy||state.rendering||state.tool==='hand'||(e.pointerType==='mouse'&&e.button!==0))return;
  e.preventDefault();canvas.setPointerCapture(e.pointerId);const p=point(e);
  if(state.tool==='erase'){state.drag={id:e.pointerId,erased:false};erase(p);return;}
  if(state.tool==='tick'){
    const {base}=state.view, dx=9/base.width,dy=9/base.height;
    const x=Math.max(dx,Math.min(1-2*dx,p.x)),y=Math.max(2*dy,Math.min(1-dy,p.y));
    pushHistory();setMarks([...marks(),{kind:'pen',points:[{x:x-dx,y:y-dy},{x,y:y},{x:x+2*dx,y:y-2*dy}]}]);return;
  }
  state.drag={id:e.pointerId,mark:{kind:state.tool,points:[p,p]}};redraw();
});
canvas.addEventListener('pointermove',e=>{
  if(!state?.drag||state.drag.id!==e.pointerId)return;
  const p=point(e);
  if(state.tool==='erase'){erase(p);return;}
  const m=state.drag.mark;if(!m)return;
  if(m.kind==='highlight')m.points[1]=p;
  else if(distance(p,m.points[m.points.length-1],m.points[m.points.length-1])>1)m.points.push(p);
  redraw();
});
function endDrag(e,cancel=false){
  if(!state?.drag||state.drag.id!==e.pointerId)return;
  const m=state.drag.mark;state.drag=null;
  if(m&&!cancel){
    if(m.points.length===2&&m.points[0].x===m.points[1].x&&m.points[0].y===m.points[1].y)m.points[1]={x:Math.min(1,m.points[0].x+.001),y:m.points[0].y};
    pushHistory();setMarks([...marks(),m]);
  }else redraw();
}
canvas.addEventListener('pointerup',e=>endDrag(e));canvas.addEventListener('pointercancel',e=>endDrag(e,true));
document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{if(state){state.tool=b.dataset.tool;updateControls();}});
$('undo').onclick=()=>{const h=state.history.get(state.page);if(h?.length)setMarks(h.pop());};
// Observações não alteram os bytes do PDF; mantém cache de retry.
function turn(delta){
  const s=state;
  if(!s?.pdf||s.rendering||s.busy||s.drag)return;
  const n=s.page, angle=((s.angles.get(n)||0)+delta+360)%360;
  if(angle)s.angles.set(n,angle);else s.angles.delete(n);
  // Keep normalized points and undo snapshots in the displayed orientation.
  for(const list of [marks(),...(s.history.get(n)||[])]){
    for(const mark of list)for(const p of mark.points){
      const {x,y}=p;
      p.x=delta>0?1-y:y;
      p.y=delta>0?x:1-x;
    }
  }
  invalidate();
  $('paperScroll').scrollTo(0,0);
  return renderPage();
}
$('left90').onclick=()=>turn(-90);
$('right90').onclick=()=>turn(90);
function goto(delta){if(!state?.pdf||state.rendering||state.busy)return;state.page=Math.min(state.pdf.numPages,Math.max(1,state.page+delta));$('paperScroll').scrollTop=0;renderPage();}
$('prevPage').onclick=()=>goto(-1);$('nextPage').onclick=()=>goto(1);
function zoom(f){if(!state||state.rendering)return;state.fit=false;state.scale=Math.max(.2,Math.min(4,state.scale*f));renderPage();}
$('zoomIn').onclick=()=>zoom(1.25);$('zoomOut').onclick=()=>zoom(.8);
$('fit').onclick=()=>{if(state){state.fit='page';renderPage();}};
$('fitWidth').onclick=()=>{if(state){state.fit='width';renderPage();}};
$('download').onclick=()=>{
  if(!state?.raw)return;const url=URL.createObjectURL(new Blob([state.raw],{type:'application/pdf'}));
  const a=el('a');a.href=url;a.download=state.row.nome_arquivo;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
async function closeViewer(force=false,refresh=false,success=''){
  if(!state)return;
  if(!force&&dirty()&&!confirm('Descartar as alterações não salvas?'))return;
  const old=state;state=null;openToken++;
  $('viewer').hidden=true;$('lista').hidden=false;
  try{old.renderTask?.cancel();if(old.loading)await old.loading.destroy();}catch{}
  if(refresh)loadList(listPage,success);
}
$('closeViewer').onclick=()=>closeViewer();
window.addEventListener('beforeunload',e=>{if(dirty()||state?.busy){e.preventDefault();e.returnValue='';}});
async function buildPDF(){
  if(state.cached)return state.cached;
  if(!state.marks.size&&!state.angles.size)return state.raw;
  const {PDFDocument,rgb,LineCapStyle}=window.PDFLib;
  const doc=await PDFDocument.load(state.raw.slice());
  if(doc.getPageCount()!==state.pdf.numPages)throw new Error('Quantidade de páginas divergente.');
  for(const [n,angle] of state.angles){
    const original=await state.pdf.getPage(n);
    doc.getPage(n-1).setRotation(window.PDFLib.degrees((original.rotate+angle)%360));
  }
  for(const [n,ms] of state.marks){
    const pdfPage=await state.pdf.getPage(n), vp=pdfPage.getViewport({scale:1,rotation:(pdfPage.rotate+(state.angles.get(n)||0))%360});
    const target=doc.getPage(n-1);
    const toPdf=p=>{const [x,y]=vp.convertToPdfPoint(p.x*vp.width,p.y*vp.height);return {x,y};};
    const a=toPdf({x:0,y:0}), b=toPdf({x:1/vp.width,y:0});
    const unit=Math.hypot(a.x-b.x,a.y-b.y);
    for(const m of ms){
      for(let i=1;i<m.points.length;i++){
        target.drawLine({start:toPdf(m.points[i-1]),end:toPdf(m.points[i]),
          thickness:(m.kind==='highlight'?12:2.5)*unit,
          color:m.kind==='highlight'?rgb(1,.82,0):rgb(.847,.125,.125),
          opacity:m.kind==='highlight'?.32:1,lineCap:LineCapStyle.Round});
      }
    }
  }
  state.cached=await doc.save();return state.cached;
}
$('finalize').onclick=async()=>{
  if(!editable()||!state.pdf||state.busy||state.rendering)return;
  if(!confirm('Finalizar conferência? O PDF no R2 será atualizado e o pedido ficará CONFERIDO.'))return;
  state.busy=true;updateControls();msg('viewerMsg','Salvando o PDF e registrando a conferência…');
  try{
    const bytes=await buildPDF();
    if(bytes.length>25*1024*1024)throw new Error('PDF acima de 25 MB. O documento não foi alterado.');
    const form=new FormData();form.append('id',state.row.id);form.append('base_sha256',state.baseHash);form.append('observacao',$('notes').value);form.append('pdf',new Blob([bytes],{type:'application/pdf'}),'pedido.pdf');
    await getJSON('pagamentos_conferir.php',{method:'POST',body:form});
    await closeViewer(true,true,'Pedido conferido com sucesso.');
  }catch(e){msg('viewerMsg',e.message,'error');}
  finally{if(state){state.busy=false;updateControls();}}
};
loadList();
