/* CUPISSA — Usa el modal original de verificación, por debajo de Wompi.
 * El servidor confirma la transacción y su registro; nunca se aprueba por cerrar el widget.
 */
(function () {
  let active;
  window.CupissaPaymentTracker = {
    start({reference, check, onTerminal, onRelease}) {
      if (active?.reference === reference) return active;
      active?.stop();
      const modal = document.getElementById('payment-processing');
      if (!modal) throw new Error('No se encontró la pantalla de verificación de CUPISSA.');
      const title=modal.querySelector('h2'), msg=modal.querySelector('p');
      const spinner=modal.querySelector('.processing-spinner'), symbol=modal.querySelector('.processing-symbol');
      const actions=modal.querySelector('.processing-actions'), retry=modal.querySelector('[data-payment-retry]'), release=modal.querySelector('[data-payment-release]');
      const resetView=()=>{
        spinner.hidden=false;symbol.hidden=true;symbol.textContent='';symbol.classList.remove('approved','declined');
        title.textContent='Verificando tu pago';
        msg.textContent='Estamos verificando la confirmación de tu pago. No cierres esta página.';
        actions.hidden=true;retry.hidden=false;retry.disabled=false;release.hidden=false;release.textContent='Volver';
      };
      resetView();
      modal.classList.add('cupissa-payment-page');
      modal.classList.remove('hidden');
      window.scrollTo(0,0);
      let stopped=false,busy=false,timer,terminal=false,closed=false,allowReturnTimer;
      const cleanup=()=>{clearTimeout(timer);clearTimeout(allowReturnTimer);document.removeEventListener('visibilitychange',wake);window.removeEventListener('pageshow',wake);window.removeEventListener('focus',wake);};
      const stop=()=>{stopped=true;cleanup();modal.classList.add('hidden');modal.classList.remove('cupissa-payment-page');resetView();if(active===handle)active=null;};
      async function poll(){
        if(stopped||terminal||busy)return;
        clearTimeout(timer);busy=true;retry.disabled=true;
        try{
          const result=await check();
          if(stopped)return;
          const status=String(result?.status||'PENDING').toUpperCase();
          if(status==='APPROVED'||['DECLINED','VOIDED','ERROR'].includes(status)){
            terminal=true;cleanup();
            const approved=status==='APPROVED';
            spinner.hidden=true;symbol.hidden=false;symbol.textContent=approved?'✓':'×';
            symbol.classList.add(approved?'approved':'declined');
            title.textContent=approved?'¡Pago aprobado!':'Pago no aprobado';
            msg.textContent=approved?'Tu pago fue confirmado y registrado correctamente en CUPISSA.':'Wompi no aprobó este pago. No se registró.';
            actions.hidden=false;retry.hidden=true;release.hidden=false;release.textContent='Continuar';
            try{await onTerminal?.({...result,status});}catch(e){console.warn('Pago verificado; error actualizando la pantalla',e);}
          }else{
            msg.textContent=closed?'Tu pago aún no ha sido confirmado. Si hubo débito, no pagues nuevamente.':'Estamos verificando la confirmación de tu pago. No cierres esta página.';
          }
        }catch(e){if(!stopped)msg.textContent='No pudimos confirmar tu pago todavía. Seguiremos verificando automáticamente.';}
        finally{busy=false;retry.disabled=false;if(!stopped&&!terminal)timer=setTimeout(poll,2500);}
      }
      function wake(){if(!document.hidden)poll();}
      const handle={reference,stop,poll,closed(){closed=true;if(!terminal){actions.hidden=false;poll();}},get terminal(){return terminal;}};
      retry.onclick=poll;
      release.onclick=()=>{
        if(terminal){stop();return;}
        if(confirm('¿Seguro que no completaste el pago? Si hubo débito, no inicies otro pago. CUPISSA seguirá recibiendo la confirmación de Wompi.')){stop();onRelease?.();}
      };
      active=handle;
      document.addEventListener('visibilitychange',wake);window.addEventListener('pageshow',wake);window.addEventListener('focus',wake);
      // Si el widget se cierra sin callback, los controles quedan disponibles detrás de Wompi.
      allowReturnTimer=setTimeout(()=>{if(!stopped&&!terminal)actions.hidden=false;},10000);
      poll();return handle;
    }
  };
})();
