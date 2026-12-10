/* CUPISSA | Historial, promociones comprobables y carrito flotante. */
(() => {
  'use strict';
  const requestedSignalIds=new Set(), dynamicSignals=new Map();
  let pendingSignalTimer=0;
  const productCards=new WeakMap(), verifiedPurchaseCounts=new Map();
  let bestSellerIds=new Set();
  // Limitar las etiquetas a cinco referencias distintas por escaparate.
  // Las promociones y la temporada activa tienen prioridad, pero necesitan ventas registradas.
  function chooseBestSellers(products) {
    const candidates=[...new Map(products.map(p=>[String(p.id),p])).values()].map(p=>{
      const id=String(p.id),signal=dynamicSignals.get(id);
      const sales=Math.max(0,verifiedPurchaseCounts.get(id)||0,Number(window.CUPISSA_PRODUCT_POPULARITY?.[id]?.total_compras||0),signal?.es_mas_vendido===true?1:0);
      const priority=Number(p.black_friday_pct)>0||signal?.es_temporada_destacada===true||isFeatured(p);
      return {id,sales,priority};
    }).filter(p=>p.sales>0).sort((a,b)=>Number(b.priority)-Number(a.priority)||b.sales-a.sales||a.id.localeCompare(b.id));
    const chosen=[];let ordinary=0;
    for(const p of candidates){
      if(chosen.length>=5)break;
      if(!p.priority&&ordinary>=2)continue;
      chosen.push(p.id);if(!p.priority)ordinary++;
    }
    return new Set(chosen);
  }
  const inCatalog=()=>typeof rawProducts!=='undefined'&&Array.isArray(rawProducts);
  const productById=id=>inCatalog()?rawProducts.find(p=>String(p.id)===String(id)):null;
  const isFeatured=p=>{
    const seasons=typeof configuredFeaturedSeasonNames==='function'&&typeof hasFeaturedSeasonConfiguration!=='undefined'&&hasFeaturedSeasonConfiguration?configuredFeaturedSeasonNames():[typeof featuredSeasonName==='string'?featuredSeasonName:''];
    if(typeof featuredSeasonProducts!=='undefined'&&featuredSeasonProducts.some(item=>String(item.id)===String(p.id)))return true;
    return [p.temporada,...(Array.isArray(p.temporadas)?p.temporadas:[])].some(t=>Boolean(t)&&seasons.includes(String(t||'').trim().toUpperCase()));
  };
  function decorate(card,p) {
    if(!card||!p) return;
    const signal=dynamicSignals.get(String(p.id));
    const featured=signal?.es_temporada_destacada===true||isFeatured(p);
    if(!featured)card.querySelector('.cupissa-season-tag')?.remove();
    if(featured&&!card.querySelector('.cupissa-season-tag')) {
      const tag=document.createElement('span');tag.className='cupissa-season-tag';tag.textContent='Temporada destacada';
      (card.querySelector('.product-card-title')?.parentElement||card).appendChild(tag);
    }
    card.querySelectorAll('.cupissa-last-day').forEach(el=>el.remove());
    if(!bestSellerIds.has(String(p.id)))card.querySelector('.cupissa-best-seller')?.remove();
    else if(!card.querySelector('.cupissa-best-seller')){
      const el=document.createElement('span');el.className='cupissa-best-seller';el.innerHTML='<i class="fa-solid fa-fire" aria-hidden="true"></i> Más vendido';
      (card.querySelector('.product-card-title')?.parentElement||card).appendChild(el);
    }
  }
  const oldCard=window.catalogProductCard;
  if(typeof oldCard==='function') window.catalogProductCard=function(product,options){
    const card=oldCard.apply(this,arguments);productCards.set(card,product);decorate(card,product);return card;
  };
  function decorateVisibleCards(){
    const cards=[...document.querySelectorAll('[data-cupissa-product-id]')];
    const getProduct=card=>productById(card.dataset.cupissaProductId)||productCards.get(card);
    bestSellerIds=chooseBestSellers(cards.map(getProduct).filter(Boolean));
    cards.forEach(card=>{const prod=getProduct(card);if(prod)decorate(card,prod);});
    scheduleVerifiedSignals();
  }
  // El catálogo dibuja sus tarjetas dentro de columnas anidadas; sincronizar
  // también después del renderizado real, no únicamente con la carga inicial.
  const previousGridRender=window.renderProductsGrid;
  if(typeof previousGridRender==='function')window.renderProductsGrid=function(){
    const result=previousGridRender.apply(this,arguments);
    queueMicrotask(decorateVisibleCards);
    return result;
  };
  const previousFeaturedRender=window.renderSeasonFeatured;
  if(typeof previousFeaturedRender==='function')window.renderSeasonFeatured=function(){
    const result=previousFeaturedRender.apply(this,arguments);
    queueMicrotask(decorateVisibleCards);
    return result;
  };
  function mixHistoryRecommendations(products) {
    if(!Array.isArray(products)||products.length<12)return products;
    let user;
    try{user=JSON.parse(localStorage.getItem('cupissa_client_session')||'null');}catch(e){}
    if(!user?.id)return products;
    let visits=[];
    try{visits=JSON.parse(localStorage.getItem('cupissa_product_history_v2:'+user.id)||'[]');}catch(e){}
    if(!Array.isArray(visits)||!visits.length)return products;
    const recent=visits.slice(0,18), favoriteIds=new Set(recent.map(p=>String(p.id)));
    const score=p=>recent.reduce((total,seen,i)=>{
      const closeness=1/(1+i*.1);
      const matches=(key,points)=>String(p[key]||'').trim().toUpperCase()
        && String(p[key]||'').trim().toUpperCase()===String(seen[key]||'').trim().toUpperCase()?points:0;
      return total+closeness*(matches('subcategoria',7)+matches('categoria',4)+matches('mundo',1));
    },0);
    const suggested=products.filter(p=>!favoriteIds.has(String(p.id)))
      .map(p=>({product:p,weight:score(p)})).filter(x=>x.weight>=4)
      .sort((a,b)=>b.weight-a.weight).slice(0,Math.min(24,Math.floor(products.length*.15)));
    if(!suggested.length)return products;
    const featured=new Set(suggested.map(x=>String(x.product.id)));
    const remaining=products.filter(p=>!featured.has(String(p.id)));
    const result=[],boosted=suggested.map(x=>x.product);
    let i=0,j=0;
    while(i<remaining.length || j<boosted.length){
      for(let n=0;n<5&&i<remaining.length;n++) result.push(remaining[i++]);
      if(j<boosted.length)result.push(boosted[j++]);
    }
    return result;
  }
  window.cupissaMixHistoryRecommendations=mixHistoryRecommendations;
  function scheduleVerifiedSignals() {
    if(pendingSignalTimer)return;
    pendingSignalTimer=setTimeout(async()=>{
      pendingSignalTimer=0;
      const ids=[...new Set([...document.querySelectorAll('[data-cupissa-product-id]')]
        .map(el=>el.dataset.cupissaProductId).filter(Boolean))]
        .filter(id=>!requestedSignalIds.has(id)).slice(0,90);
      if(!ids.length)return;
      ids.forEach(id=>requestedSignalIds.add(id));
      try {
        // Consultar también las compras de ofertas que no están en los lotes de Inicio.
        try {
          const {data:rows,error}=await supabaseClient.rpc('cupissa_obtener_ranking_productos_web',{p_product_ids:ids});
          if(!error)(rows||[]).forEach(row=>verifiedPurchaseCounts.set(String(row.product_id),Math.max(0,Number(row.total_compras)||0)));
        } catch(e){}
        const {data:signals,error:signalsError}=await supabaseClient.rpc('cupissa_senales_catalogo',{p_product_ids:ids});
        if(!signalsError)(signals||[]).forEach(r=>dynamicSignals.set(String(r.producto_id),{
          es_mas_vendido:r.es_mas_vendido===true,es_temporada_destacada:r.es_temporada_destacada===true
        }));
        decorateVisibleCards();
      } catch(e){decorateVisibleCards();}
    },500);
  }
  const originalActivity=window.loadCupissaProductPopularity;
  if(typeof originalActivity==='function')window.loadCupissaProductPopularity=async function(){
    const result=await originalActivity.apply(this,arguments);
    decorateVisibleCards();return result;
  };
  function recordVisit(p) {
    let account; try {account=JSON.parse(localStorage.getItem('cupissa_client_session')||'null');}catch(e){}
    if(!account?.id) return;
    const key='cupissa_product_history_v2:'+account.id;
    let history=[];try{history=JSON.parse(localStorage.getItem(key)||'[]');}catch(e){}
    if(!Array.isArray(history))history=[];
    history=history.filter(h=>String(h.id)!==String(p.id));
    history.unshift({id:p.id,nombre:p.nombre,foto:p.fotos?.[0]||'',mundo:p.mundo,categoria:p.categoria,subcategoria:p.subcategoria,when:Date.now()});
    try{localStorage.setItem(key,JSON.stringify(history.slice(0,100)));}catch(e){}
  }
  function ensureFloatingCart(){
    let float=document.getElementById('cupissa-floating-cart');
    if(float)return float;
    float=document.createElement('button');float.type='button';float.id='cupissa-floating-cart';
    float.setAttribute('aria-label','Abrir carrito de compras');
    float.innerHTML='<i class="fa-solid fa-bag-shopping"></i><span>Carrito</span><small class="cupissa-floating-cart-count" hidden>0</small>';
    float.onclick=event=>{
      event.preventDefault();event.stopPropagation();
      // Cerrar la ficha modifica el historial del navegador de forma asíncrona.
      // Abrir el carrito después evita que el evento popstate lo cierre de nuevo.
      let opened=false;
      const showCart=()=>{
        if(opened)return;opened=true;
        window.removeEventListener('popstate',afterProductHistory);
        window.openCartModal?.();
      };
      const afterProductHistory=()=>setTimeout(showCart,50);
      window.addEventListener('popstate',afterProductHistory,{once:true});
      window.closeOptionsModal?.();
      setTimeout(showCart,900);
    };
    document.body.appendChild(float);window.cupissaSyncFloatingCartCount?.();return float;
  }
  window.cupissaSyncFloatingCartCount=total=>{
    const float=document.getElementById('cupissa-floating-cart');
    if(!float)return;
    const badge=float.querySelector('.cupissa-floating-cart-count');
    if(!badge)return;
    let quantity=Number(total);
    if(!Number.isFinite(quantity)){
      quantity=typeof cart!=='undefined'&&Array.isArray(cart)
        ?cart.reduce((sum,item)=>sum+Number(item.cantidad||1),0):0;
    }
    badge.textContent=String(quantity);
    badge.hidden=quantity<=0;
    float.setAttribute('aria-label','Abrir carrito, '+quantity+' productos');
  };
  function renderReferenceInModal(p) {}
  document.addEventListener('change',event=>{
    if(event.target.closest('#modal-product-options') && typeof selectedProductModal!=='undefined'&&selectedProductModal)
      requestAnimationFrame(()=>renderReferenceInModal(selectedProductModal));
  });
  document.addEventListener('click',event=>{
    if(event.target.closest('#modal-product-options button')&&typeof selectedProductModal!=='undefined'&&selectedProductModal)
      setTimeout(()=>renderReferenceInModal(selectedProductModal),30);
  });
  const oldOpen=window.openOptionsModal;
  if(typeof oldOpen==='function')window.openOptionsModal=function(id){
    const result=oldOpen.apply(this,arguments);
    const product=productById(id);
    if(product){
      recordVisit(product);
      renderReferenceInModal(product);
      const float=ensureFloatingCart();float.hidden=false;
    }
    return result;
  };
  const oldClose=window.closeOptionsModal;
  if(typeof oldClose==='function')window.closeOptionsModal=function(){
    const float=document.getElementById('cupissa-floating-cart');if(float)float.hidden=true;
    return oldClose.apply(this,arguments);
  };
  function openById(id) {
    if(!id)return;
    const open=p=>{if(!p)return; window.openOptionsModal?.(p.id);};
    if(productById(id)){setTimeout(()=>open(productById(id)),300);return;}
    // Permite abrir un producto desde historial incluso si no está en el lote actual.
    supabaseClient.from('productos').select('id,nombre,mundo,mundos,categoria,categorias,subcategoria,subcategorias,temporada,temporadas,black_friday_pct,precio_detal,precio_mayorista,cant_min_mayorista,porcentaje_anticipo,dias_preparacion,pago_contraentrega,produccion_express,personalizable,al_por_mayor,venta,alquiler,credito,precio_alquiler,valor_deposito,tallas,colores,fotos,created_at,descripcion,accesorios,oculto')
      .eq('id',id).eq('oculto',false).maybeSingle().then(({data})=>{
        if(!data)return;
        if(inCatalog()&&!productById(id))rawProducts.push(normalizeProduct(data));
        setTimeout(()=>open(productById(id)),800);
      });
  }
  function tryOpenDeepLink() {
    openById(new URLSearchParams(location.search).get('cupissa_product'));
  }
  function restoreReorder(){
    let ids=[];try{ids=JSON.parse(sessionStorage.getItem('cupissa_reorder_products')||'[]');}catch(e){}
    if(!Array.isArray(ids)||!ids.length)return;
    sessionStorage.removeItem('cupissa_reorder_products');
    const panel=document.createElement('aside');panel.id='cupissa-reorder-tray';
    panel.innerHTML='<strong>Volver a comprar</strong><p>Selecciona tus productos y confirma tallas, colores y cantidades antes de agregarlos al carrito.</p>';
    ids.forEach(id=>{
      const button=document.createElement('button');button.textContent='Ver producto CUP-'+String(id).slice(-4);
      button.onclick=()=>{
        const match=productById(id);
        if(match)window.openOptionsModal?.(match.id);
        else location.href='/catalogo/?cupissa_product='+encodeURIComponent(id);
      };
      panel.appendChild(button);
    });
    const close=document.createElement('button');close.textContent='Cerrar';close.onclick=()=>panel.remove();
    panel.appendChild(close);document.body.appendChild(panel);
  }
  function observeCatalogCards(){
    ['products-grid','season-featured-grid','promociones-grid'].forEach(id=>{
      const grid=document.getElementById(id);if(!grid)return;
      new MutationObserver(mutations=>{
        if(mutations.some(m=>[...m.addedNodes].some(node=>
          node.nodeType===1 && (
            node.matches?.('[data-cupissa-product-id]') ||
            node.querySelector?.('[data-cupissa-product-id]')
          ))))decorateVisibleCards();
      }).observe(grid,{childList:true,subtree:true});
    });
  }
  document.addEventListener('DOMContentLoaded',()=>{
    ensureFloatingCart().hidden=true;
    observeCatalogCards();
    scheduleVerifiedSignals();tryOpenDeepLink();restoreReorder();
    setInterval(()=>{requestedSignalIds.clear();dynamicSignals.clear();verifiedPurchaseCounts.clear();decorateVisibleCards();},300000);
    window.addEventListener('message',event=>{
      if(event.origin!==location.origin)return;
      if(event.data?.type==='CUPISSA_OPEN_JUEGA'&&window.CUPISSA_IS_APP) {
        window.cupissaOpenTasks?.();
      } else if(event.data?.type==='CUPISSA_OPEN_PRODUCT') {
        window.closeProfileModal?.();openById(event.data.id);
      } else if(event.data?.type==='CUPISSA_REORDER') {
        window.closeProfileModal?.();
        sessionStorage.setItem('cupissa_reorder_products',JSON.stringify(event.data.ids||[]));
        restoreReorder();openById(event.data.ids?.[0]);
      }
    });
  });
})();
