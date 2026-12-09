(function(){
'use strict';
let pending=null;
window.cupissaConfirmWompiReminder=function(){
 if(pending)return pending;
 pending=new Promise(resolve=>{
  const dialog=document.createElement('dialog');
  dialog.setAttribute('aria-labelledby','cupissa-wompi-reminder-title');
  dialog.style.cssText='border:0;border-radius:26px;padding:0;width:min(92vw,440px);max-width:92vw;color:#301425;background:white;box-shadow:0 20px 80px #0005;font-family:inherit;';
  const style=document.createElement('style');
  style.textContent='dialog.cupissa-wompi-reminder::backdrop{background:rgba(25,12,24,.73);backdrop-filter:blur(5px)} dialog.cupissa-wompi-reminder[open]{animation:cupissaReminderIn .25s ease-out}@keyframes cupissaReminderIn{from{opacity:0;transform:translateY(15px) scale(.96)}to{opacity:1;transform:none}} @media(prefers-reduced-motion:reduce){dialog.cupissa-wompi-reminder[open]{animation:none}}';
  dialog.className='cupissa-wompi-reminder';
  dialog.innerHTML='<div style="padding:25px;text-align:center"><div aria-hidden="true" style="margin:0 auto 14px;width:60px;height:60px;border-radius:20px;background:#fff0f7;color:#d92375;font-size:34px;display:grid;place-items:center;font-weight:900">!</div><p style="color:#ce1768;font-size:12px;font-weight:800;letter-spacing:2px;margin:0 0 8px">CUPISSA · PAGO SEGURO</p><h2 id="cupissa-wompi-reminder-title" style="font-size:23px;line-height:1.2;margin:0 0 14px;font-weight:900">¡Un momento antes de pagar!</h2><p style="font-size:15px;line-height:1.6;margin:0 0 15px">Al finalizar el pago, recuerda dar en <strong>«VOLVER AL COMERCIO»</strong> para que tu pago quede registrado.</p><div style="background:#fff0f7;border:1px solid #f7c8dd;border-radius:14px;padding:13px;color:#ab1558;font-size:15px;font-weight:800;margin-bottom:15px">↩ VOLVER AL COMERCIO</div><p style="font-size:12px;line-height:1.5;margin:0 0 20px;color:#75636e">CUPISSA también verifica automáticamente el pago con Wompi. Solo se confirma cuando Wompi lo aprueba.</p><button type="button" data-continue style="width:100%;padding:15px;border:0;border-radius:14px;background:#d91b77;color:#fff;font-weight:800;font-size:16px;cursor:pointer">Entendido, continuar a Wompi</button><button type="button" data-cancel style="width:100%;padding:12px;margin-top:8px;border:0;background:transparent;color:#79546a;font-weight:700;cursor:pointer">Cancelar</button></div>';
  document.head.append(style);document.body.append(dialog);
  const previous=document.activeElement;
  let done=false;
  function finish(value){if(done)return;done=true;dialog.close();dialog.remove();style.remove();pending=null;previous?.focus?.();resolve(value);}
  dialog.querySelector('[data-continue]').addEventListener('click',()=>finish(true));
  dialog.querySelector('[data-cancel]').addEventListener('click',()=>finish(false));
  dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
  dialog.showModal();
  dialog.querySelector('[data-cancel]').focus();
 });
 return pending;
};
})();
