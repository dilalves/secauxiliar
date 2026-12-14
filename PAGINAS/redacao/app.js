'use strict';
const $=id=>document.getElementById(id), src=$('source'), dst=$('preview');
const ctx=c=>c.getContext('2d',{willReadFrequently:true});
let points,qr,omr,version;
function show(i){
 ['start','adjust','review','done','inspect'].forEach((s,n)=>$(s).hidden=n!==i);
 $('step').textContent=i===3?'CONCLUÍDO':'ETAPA '+([1,1,2,3,3][i])+' DE 3';
 $('title').textContent=['Envie sua redação','Confira os cantos','Confirme seus dados','Redação recebida','Confira a imagem'][i];
 $('notice').textContent=''; window.scrollTo(0,0);
}
async function run(msg,fn){
 document.querySelectorAll('button').forEach(b=>b.disabled=true);
 $('notice').textContent=msg;
 try{await fn()}catch(e){$('notice').textContent=e.message; $('notice').scrollIntoView({block:'nearest'})}
 finally{document.querySelectorAll('button').forEach(b=>b.disabled=false)}
}
async function api(data){
 if(location.protocol==='file:'){
  if(data.get('acao')==='tema'&&data.get('qrcode')==='26082')return {tipoprova:'UNESP',caderno:'Laboratório de Redação 38',tema1:'A medicalização da vida na era do diagnóstico'};
  throw Error('Teste local disponível apenas para o folheto 38. O envio está desativado.');
 }
 const r=await fetch('https://apisec.secauxiliar.com.br/sec/redacao_envio.php',{credentials:'include',method:'POST',headers:{'X-SEC':'redacao'},body:data,signal:AbortSignal.timeout(150000)});
 const j=await r.json().catch(()=>({erro:'Serviço indisponível. Tente novamente.'}));
 if(!r.ok||j.erro)throw Error(j.erro||'Falha no envio.');return j
}
function scaled(c,max){
 const a=document.createElement('canvas'),s=Math.min(1,max/Math.max(c.width,c.height));
 a.width=Math.round(c.width*s);a.height=Math.round(c.height*s);ctx(a).drawImage(c,0,0,a.width,a.height);return a
}
// Componentes escuros compactos nas quatro regiões externas.
function corners(live=false){
 const a=scaled(src,1200),w=a.width,h=a.height,d=ctx(a).getImageData(0,0,w,h).data;
 const mask=new Uint8Array(w*h),stack=new Int32Array(w*h);
 for(let i=0;i<mask.length;i++)mask[i]=(d[i*4]+2*d[i*4+1]+d[i*4+2])<440;
 const anchors=[[.111,.047],[.949,.046],[.949,.937],[.111,.937]],best=[9,9,9,9];
 points=anchors.map(p=>p.slice());
 for(let i=0;i<mask.length;i++){
  if(!mask[i])continue;
  let l=w,r=0,t=h,b=0,n=1,size=0;stack[0]=i;mask[i]=0;
  while(n){
   const k=stack[--n],x=k%w,y=Math.floor(k/w);size++;
   l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
   for(const j of [k-1,k+1,k-w,k+w])if(mask[j]){mask[j]=0;stack[n++]=j}
  }
  const dx=r-l+1,dy=b-t+1,x=(l+r+1)/2/w,y=(t+b+1)/2/h;
  if(dx<w*.008||dx>w*.033||dx/dy<.62||dx/dy>1.5||size<dx*dy*.68)continue;
  anchors.forEach(([u,v],j)=>{
   const score=Math.hypot(x-u,y-v)+.08*Math.abs(dx/w/.017-1);
   if(score<.23&&score<best[j]){points[j]=[x,y];best[j]=score}
  })
 }
 if(live)return best.map((score,i)=>score<.11&&Math.abs(points[i][0]-anchors[i][0])<=.034&&Math.abs(points[i][1]-anchors[i][1])<=.026);
 handles(best);
}
function handles(best=[]){
 document.querySelectorAll('.dot').forEach(e=>e.remove());
 points.forEach((p,i)=>{
  const el=document.createElement('div');el.className='dot';$('box').append(el);
  function place(){el.style.left=p[0]*100+'%';el.style.top=p[1]*100+'%'}place();
  el.onpointerdown=e=>el.setPointerCapture(e.pointerId);
  el.onpointermove=e=>{if(!el.hasPointerCapture(e.pointerId))return;
   const rect=src.getBoundingClientRect(),clamp=x=>Math.min(1,Math.max(0,x));
   p[0]=clamp((e.clientX-rect.left)/rect.width);p[1]=clamp((e.clientY-rect.top)/rect.height);place()}
 });
 show(1);if(best.includes(9))$('notice').textContent='Confira os pontos amarelos. Algumas marcas ficaram em dúvida.'
}
function align(fast=false){
 const w=src.width,h=src.height,[[a,b],[c,d],[e,f],[g,k]]=points.map(([x,y])=>[x*w,y*h]);
 if(Math.min(c-a,e-g)<w*.45||Math.min(k-b,f-d)<h*.48)throw Error('Ajuste os quatro pontos ou refaça a foto.');
 const A=c-e,B=g-e,C=a-c+e-g,D=d-f,E=k-f,F=b-d+f-k;
 const G=(C*E-B*F)/(A*E-B*D),H=(A*F-C*D)/(A*E-B*D);
 const data=ctx(src).getImageData(0,0,w,h).data;
 dst.width=420*4;dst.height=(fast?132:590)*4;
 const out=ctx(dst).createImageData(dst.width,dst.height);out.data.fill(255);
 for(let y=0,i=0;y<dst.height;y++)for(let x=0;x<dst.width;x++,i+=4){
  const u=(x/4-10)/400,v=(y/4-10)/570,z=1+G*u+H*v;
  const X=Math.round((a+(c-a+G*c)*u+(g-a+H*g)*v)/z),Y=Math.round((b+(d-b+G*d)*u+(k-b+H*k)*v)/z);
  if(X<0||Y<0||X>=w||Y>=h)continue;
  const j=(X+Y*w)*4;for(let m=0;m<3;m++)out.data[i+m]=data[j+m]
 }
 ctx(dst).putImageData(out,0,0);
 const crop=ctx(dst).getImageData(160,180,370,320);
 qr=jsQR(crop.data,crop.width,crop.height,{inversionAttempts:'dontInvert'})?.data.trim();
 if(!/^\d{5}$/.test(qr||''))throw Error('QR Code não identificado. Use a página com as linhas, confira os pontos e evite sombras.');
 function dark(x,y,r){
  let sum=0,n=0;
  for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++)if(i*i+j*j<=r*r){
   let p=4*(Math.round(y*4+j)*dst.width+Math.round(x*4+i));
   sum+=out.data[p]+out.data[p+1]+out.data[p+2];n++
  }return 1-sum/(765*n)
 }
 for(const [x,y] of [[10,10],[410,10],[10,115.5],...(fast?[]:[[410,580],[10,580]])])
 if(dark(x,y,9)<.46)throw Error('Confira os quatro cantos. A marca acima da primeira linha também precisa aparecer.');
 omr='';
 for(let row=0;row<7;row++){
  const scores=Array.from({length:10},(_,i)=>[dark(316.7+i*9.87,49.4+row*9.94,10),i]).sort((a,b)=>b[0]-a[0]);
  if(scores[0][0]<.55||scores[1][0]>.46||scores[0][0]-scores[1][0]<.25){omr='';break}
  omr+=scores[0][1]
 }
}
$('choose').onclick=()=>$('photo').click();
for(const input of [$('camera'),$('photo')])input.onchange=()=>run('Preparando foto…',async()=>{
 const file=input.files[0];input.value='';if(!file)return show(0);
 const img=new Image(),url=URL.createObjectURL(file);
 try{img.src=url;await img.decode()}catch{throw Error('Escolha uma foto JPG ou PNG.')}finally{URL.revokeObjectURL(url)}
 const s=Math.min(1,3000/Math.max(img.naturalWidth,img.naturalHeight));
 src.width=img.naturalWidth*s;src.height=img.naturalHeight*s;
 if(Math.min(src.width,src.height)<900)throw Error('A foto tem pouca resolução. Fotografe novamente mais perto.');
 ctx(src).drawImage(img,0,0,src.width,src.height);corners()
});
$('rotate').onclick=()=>{
 const a=scaled(src,3000);src.width=a.height;src.height=a.width;
 const c=ctx(src);c.translate(src.width,0);c.rotate(Math.PI/2);c.drawImage(a,0,0);c.resetTransform();corners()
};
$('next').onclick=()=>run('Identificando a proposta…',async()=>{
 await new Promise(r=>setTimeout(r,25));align();await reviewData()
});
async function reviewData(){
 const t=await api(new URLSearchParams({qrcode:qr,acao:'tema'}));
 $('themes').textContent=['Código '+qr+' · '+t.tipoprova,t.caderno,t.tema1,t.tema2,t.tema3].filter(v=>v&&v!=='0').join('\n');
 $('mat').value=omr;$('ok').checked=false;version='';
 $('read').textContent=omr?'Matrícula lida na folha. Confira os sete dígitos.':'Digite os sete dígitos da sua matrícula.';
 show(2);
 if(location.protocol==='file:'){
  $('send').hidden=true;$('notice').textContent='Teste local. Nenhum dado será enviado.';
 }
}
$('edit').onclick=()=>handles();
$('identity').onsubmit=e=>{
 e.preventDefault(); $('ok').checked=false;
 $('summary').textContent='Código '+qr+' · Matrícula '+$('mat').value;show(4);
 if(location.protocol==='file:')$('notice').textContent='Teste local. O envio está desativado.';
};
$('correct').onclick=()=>show(2);
document.querySelectorAll('.back').forEach(b=>b.onclick=()=>{src.width=dst.width=1;$('mat').value='';$('full').querySelector('img').removeAttribute('src');show(0)});
$('preview').onclick=$('zoom').onclick=()=>{$('full').querySelector('img').src=dst.toDataURL('image/jpeg',.94);$('full').showModal()};
$('full').querySelector('button').onclick=()=>$('full').close();
const jpg=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Falha ao preparar a foto.')),'image/jpeg',.94));
$('form').onsubmit=e=>{
 e.preventDefault();run('Enviando sua redação…',async()=>{
 const m=$('mat').value,fd=new FormData();
 fd.set('qrcode',qr);fd.set('matricula',m);fd.set('origem',m===omr?'OMR':'MANUAL');fd.set('acao','enviar');
 fd.set('original',await jpg(src),'foto.jpg');fd.set('alinhada',await jpg(dst),'folha.jpg');
 let r=await api(fd);
 if(r.substituir){
  if(!confirm('Já existe uma redação aguardando integração. Substituir pela nova foto?')){$('notice').textContent='Envio anterior mantido.';return}
  fd.set('versao',r.substituir);r=await api(fd)
 }
 if(!r.id)throw Error('Não foi possível confirmar o envio.');
 $('receipt').textContent='Protocolo '+r.id+' · Proposta '+qr;show(3)
 })
};
