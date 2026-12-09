/**
 * CUPISSA | Portal de pagos / apertura de Wompi y confirmación.
 * El navegador NO modifica créditos: el servidor verifica el pago con Wompi
 * y aplica el abono. Aquí solo se abre el widget y se consulta el resultado.
 */

const PENDING_CREDIT_KEY = 'cupissa_pending_credit_payment';
let recoveringCreditPayment = false;

function savePendingCreditPayment(data) {
    try { localStorage.setItem(PENDING_CREDIT_KEY, JSON.stringify(data)); } catch (_) {}
}

function clearPendingCreditPayment() {
    try { localStorage.removeItem(PENDING_CREDIT_KEY); } catch (_) {}
}

/** Muestra el resultado y refresca el panel. Devuelve true si el pago quedó aplicado. */
async function handleCreditPaymentResult(result) {
    const status = String(result?.status || 'PENDING').toUpperCase();

    if (status === 'APPROVED') {
        clearPendingCreditPayment();
        try {
            await loadClientDashboard();
        } catch (refreshError) {
            console.warn('El abono quedó aplicado, pero no se pudo refrescar el panel:', refreshError);
        }
        showToast(result.duplicate
            ? 'Este pago ya estaba aplicado. Tu crédito está actualizado.'
            : '¡Pago aprobado! Tu abono se aplicó y se actualizó tu próxima fecha de pago.', false);
        return true;
    }

    if (status === 'PENDING') {
        showToast('Estamos verificando tu pago con Wompi. No pagues de nuevo: recarga el portal en unos minutos.', true);
        return false;
    }

    clearPendingCreditPayment();
    showToast(`El pago no fue aprobado por Wompi (${status}). Tu crédito no se modificó.`, true);
    return false;
}

let creditTracker = null;
function trackCreditPayment(pending) {
    const button = document.querySelector('button[onclick="openPaymentGateway()"]');
    if(button) button.disabled=true;
    creditTracker = window.CupissaPaymentTracker.start({
        reference: pending.reference,
        check: () => confirmCreditPayment(pending, {attempts:1}),
        onTerminal: async result => {
            recoveringCreditPayment=true;
            try { await handleCreditPaymentResult(result); }
            finally { recoveringCreditPayment=false; if(button){button.disabled=false;button.dataset.processing='0';} selectPaymentOption(selectedOption); }
        },
        onRelease: () => {creditTracker=null;if(button){button.disabled=false;button.dataset.processing='0';}selectPaymentOption(selectedOption);}
    });
    return creditTracker;
}
async function recoverApprovedCreditPayment() {
    if(recoveringCreditPayment || (creditTracker && !creditTracker.terminal)) return false;
    let pending;
    try{pending=JSON.parse(localStorage.getItem(PENDING_CREDIT_KEY)||'null');}catch(_){}
    if(!pending?.reference || String(currentClient?.id)!==String(pending.clientId)) return false;
    trackCreditPayment(pending).closed();
    return true;
}
async function openPaymentGateway() {
    if(creditTracker && !creditTracker.terminal) return;
    const amountToPay=selectedOption==='min'?Math.min(Number(minAmountWithMora),Number(totalAmount)):Number(totalAmount);
    if(!currentClient?.id || !Number.isFinite(amountToPay) || amountToPay<=0){showToast('Verifica tu sesión y el saldo pendiente.',true);return;}
    const button=document.querySelector('button[onclick="openPaymentGateway()"]');
    if(button?.dataset.processing==='1')return;
    if(button){button.dataset.processing='1';button.disabled=true;}
    let pending,tracker;
    try{
        if (!(await window.cupissaConfirmWompiReminder())) return;
        const payment=await payWithWompi({amount:amountToPay,paymentType:selectedOption,client:currentClient,onPrepared(prepared){
            pending={reference:String(prepared.reference),transactionId:'',clientId:String(currentClient.id),createdAt:new Date().toISOString(),amount:Number(prepared.amount||amountToPay),amountInCents:Number(prepared.amountInCents)};
            savePendingCreditPayment(pending);
            tracker=trackCreditPayment(pending);
        }});
        if(!tracker?.terminal && payment.transaction?.id){
            pending.transactionId=String(payment.transaction.id);
            savePendingCreditPayment(pending);
        }
    }catch(error){
        if(!tracker)showToast(error?.message||'No fue posible abrir Wompi.',true);
    }finally{
        tracker?.closed();
        if(button){button.dataset.processing='0';button.disabled=!!tracker&&!tracker.terminal;}
        if(!tracker||tracker.terminal)selectPaymentOption(selectedOption);
    }
}
