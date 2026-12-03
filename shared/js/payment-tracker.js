/* CUPISSA — Seguimiento independiente del iframe de Wompi. */
(function () {
  let active;
  window.CupissaPaymentTracker = {
    start({reference, check, onTerminal, onRelease}) {
      if (active?.reference === reference) return active;
      active?.stop();
      const panel = document.createElement('aside');
      panel.setAttribute('aria-label','Estado del pago CUPISSA');
      panel.style.cssText = 'position:fixed;bottom:env(safe-area-inset-bottom,0px);left:50%;transform:translateX(-50%);width:min(96vw,460px);box-sizing:border-box;z-index:2147483647;background:#fff;color:#222;border:1px solid #ec4899;border-radius:12px 12px 0 0;padding:10px 14px;box-shadow:0 -3px 18px #0003;font:13px system-ui,sans-serif;text-align:left';
      panel.innerHTML = '<strong style="display:block;color:#be185d">CUPISSA · Verificando pago</strong><div role="status" aria-live="polite" style="margin:3px 0">Esperando confirmación de Wompi. No pagues dos veces.</div><small></small><div style="display:flex;gap:12px;margin-top:5px"><button type="button">Consultar ahora</button><button type="button" hidden>Dejar de consultar</button></div>';
      const title=panel.querySelector('strong'), msg=panel.querySelector('[role=status]'), ref=panel.querySelector('small');
      const [retry,release]=panel.querySelectorAll('button');
      ref.textContent=reference;
      for(const btn of [retry,release]) btn.style.cssText='background:#fff;border:1px solid #ddd;border-radius:5px;padding:4px 7px;color:#333;cursor:pointer';
      document.body.append(panel);
      let stopped=false,busy=false,timer,terminal=false,closed=false;
      const cleanup=()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',wake);window.removeEventListener('pageshow',wake);window.removeEventListener('focus',wake);};
      const stop=()=>{stopped=true;cleanup();panel.remove();if(active===handle)active=null;};
      async function poll(){
        if(stopped||terminal||busy)return;
        clearTimeout(timer);busy=true;retry.disabled=true;
        try {
          const result=await check();
          if(stopped)return;
          const status=String(result?.status||'PENDING').toUpperCase();
          if(status==='APPROVED'||['DECLINED','VOIDED','ERROR'].includes(status)){
            terminal=true;cleanup();retry.hidden=true;release.hidden=false;release.textContent='Cerrar aviso';
            title.style.color=status==='APPROVED'?'#15803d':'#b91c1c';
            title.textContent=status==='APPROVED'?'✓ PAGO APROBADO':'PAGO NO APROBADO';
            msg.textContent=status==='APPROVED'?'Confirmado por Wompi y registrado en CUPISSA.':'Wompi no aprobó este pago. No se registró.';
            try { await onTerminal?.(result); } catch(e){console.warn('Pago verificado; error actualizando la pantalla',e);}
          }else{
            msg.textContent=closed?'Pago aún no confirmado. Si hubo débito, no pagues nuevamente.':'Esperando confirmación de Wompi. No pagues dos veces.';
          }
        }catch(e){if(!stopped)msg.textContent='No se pudo verificar aún. Reintentando; no pagues nuevamente.';}
        finally{busy=false;retry.disabled=false;if(!stopped&&!terminal)timer=setTimeout(poll,document.hidden?8000:2500);}
      }
      function wake(){if(!document.hidden)poll();}
      const handle={reference,stop,poll,closed(){closed=true;if(!terminal){release.hidden=false;poll();}},get terminal(){return terminal;}};
      retry.onclick=poll;
      release.onclick=()=>{if(terminal){stop();return;}if(confirm('¿Seguro que no completaste el pago? Si hubo débito, no inicies otro pago. CUPISSA seguirá recibiendo la confirmación de Wompi.')){stop();onRelease?.();}};
      active=handle;
      document.addEventListener('visibilitychange',wake);window.addEventListener('pageshow',wake);window.addEventListener('focus',wake);
      poll();return handle;
    }
  };
})();
