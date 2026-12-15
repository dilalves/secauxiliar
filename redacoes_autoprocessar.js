(()=>{
 if(window.secRedacoesAtivo)return;
 window.secRedacoesAtivo=true;
 const url='https://apisec.secauxiliar.com.br/sec/redacoes_conferencia.php';
 async function post(acao,data={}){
  const r=await fetch(url,{method:'POST',credentials:'include',cache:'no-store',body:new URLSearchParams({acao,...data})});
  const j=await r.json();if(!j.ok)throw Error(j.error||'Falha de leitura');return j;
 }
 async function tick(){
  let delay=25000;
  try{
   const j=await post('proxima');
   if(j.id){
    let codigo='';
    try{
     if(!window.jsQR)await new Promise((resolve,reject)=>{
      const s=document.createElement('script');s.src='/PAGINAS/jsQR.js';s.onload=resolve;s.onerror=reject;document.head.append(s);
     });
     const im=new Image();im.src=j.imagem;await im.decode();
     const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
     const g=c.getContext('2d');g.drawImage(im,0,0);
     codigo=window.jsQR(g.getImageData(0,0,c.width,c.height).data,c.width,c.height)?.data.trim()||'';
    }catch(e){console.warn('QR de redação indisponível',e)}
    await post('qr',{id:j.id,token:j.token,codigo});delay=1800;
   }
  }catch(e){console.warn('OMR de redações',e.message);delay=60000}
  setTimeout(tick,delay);
 }
 setTimeout(tick,4500);
})();
