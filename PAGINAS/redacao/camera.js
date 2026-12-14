'use strict';
const video=$('video'),marks=[...document.querySelectorAll('#frame rect')],tags=[...document.querySelectorAll('#tags span')];
let stream,timer,serial=0,previous=null,count=0,lastFrame=-1;
function statusGuide(flags=[],verified=false,number=false){
 const all=flags.length===4&&flags.every(Boolean)&&verified;
 marks.forEach((el,i)=>el.classList.toggle('hit',!!(i<4?flags[i]:i===5?number:verified)));
 tags.forEach((el,i)=>el.classList.toggle('hit',!![all,verified,number][i]));
 tags[0].textContent=all?'✓ Marcas':'Marcas';
 tags[1].textContent=verified?'✓ '+qr:'QR Code';
 tags[2].textContent=number?'✓ '+omr:'Matrícula';
 $('stability').value=count
}
function closeCamera(){
 serial++;clearTimeout(timer);
 if(stream)stream.getTracks().forEach(t=>t.stop());
 stream=null;video.srcObject=null;$('live').hidden=true;
 previous=null;count=0;lastFrame=-1
}
function backToStart(){closeCamera();show(0)}
$('cancel').onclick=backToStart;
window.addEventListener('pagehide',closeCamera);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!$('live').hidden)backToStart()});
function frame(){
 const w=video.videoWidth,h=video.videoHeight,ratio=478/640;
 const W=Math.min(w,h*ratio),H=W/ratio;
 if(W<899.5)throw Error('Resolução baixa. Use a câmera normal do aparelho.');
 const width=Math.min(2200,Math.round(W)),height=Math.round(width/ratio);
 if(src.width!==width||src.height!==height){src.width=width;src.height=height}
 ctx(src).drawImage(video,(w-W)/2,(h-H)/2,W,H,0,0,width,height)
}
function stable(){
 const same=previous&&previous.qr===qr&&previous.omr===omr&&points.every(([x,y],i)=>Math.hypot(x-previous.points[i][0],y-previous.points[i][1])<.009);
 count=same?count+1:1;
 previous={qr,omr,points};return count>=3
}
function inspectFrame(id){
 if(id!==serial)return;
 if(video.readyState<2||lastFrame===video.currentTime){timer=setTimeout(()=>inspectFrame(id),130);return}
 lastFrame=video.currentTime;let flags=[],valid=false;
 try{
  frame();flags=corners(true);
  if(!flags.every(Boolean))throw Error('Encaixe os quatro quadrados dos cantos nas guias amarelas.');
  align(true);valid=true;
  if(!omr)throw Error('Preencha as bolhas ou use a captura manual para digitar a matrícula.');
  const ready=stable();statusGuide(flags,true,true);
  $('hint').textContent='Mantenha o celular parado…';
  if(ready){
   align();
   if(!omr||omr!==previous.omr||qr!==previous.qr)throw Error('Confira o foco da câmera.');
   closeCamera();handles();run('Consultando a proposta…',reviewData);return
  }
 }catch(e){
  previous=null;count=0;statusGuide(flags,valid,false);$('hint').textContent=e.message;
 }
 timer=setTimeout(()=>inspectFrame(id),230)
}
$('manual').onclick=()=>{
 try{frame();closeCamera();corners()}
 catch{backToStart();$('camera').click()}
};
$('shoot').onclick=async()=>{
 if(!navigator.mediaDevices?.getUserMedia){$('camera').click();return}
 closeCamera();const id=serial;
 $('live').hidden=false;$('hint').textContent='Permita o uso da câmera.';statusGuide();
 try{
  const incoming=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:2560},height:{ideal:1920}}});
  if(id!==serial){incoming.getTracks().forEach(t=>t.stop());return}
  stream=incoming;video.srcObject=stream;await video.play();
  if(id!==serial)return;
  $('hint').textContent='Aponte para a página com as linhas.';inspectFrame(id)
 }catch(e){
  if(id!==serial)return;
  backToStart();$('notice').textContent='Não foi possível abrir a câmera ao vivo. Libere o acesso nas configurações ou escolha uma foto da galeria.'
 }
};
