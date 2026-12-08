/* CUPISSA | Botón Atrás protegido en celular, PC y PWA.
   Dentro del catálogo vuelve al inicio y cierra paneles; desde una ficha o
   cualquier página independiente regresa al catálogo, nunca al sitio anterior. */
(() => {
  'use strict';
  const isEmbedded = window.top !== window.self;
  const CATALOG_PATH = '/catalogo/';
  const normalizePath = value => {
    const clean = String(value || '/').replace(/\/index\.html$/i, '/');
    return clean.endsWith('/') ? clean : `${clean}/`;
  };
  const isCatalogPage = () => window.cupissaCatalogRoutePage === true || normalizePath(window.location.pathname) === CATALOG_PATH || history.state?.cupissaProductModal === true;

  function installBackGuard() {
    const path = normalizePath(window.location.pathname);
    if (isCatalogPage()) return;
    if (history.state?.cupissaCustomerBackGuardPath === path) return;
    try {
      history.pushState({ ...(history.state || {}), cupissaCustomerBackGuard:true, cupissaCustomerBackGuardPath:path }, '', window.location.href);
    } catch (error) {
      console.warn('[CUPISSA] No fue posible proteger la navegación Atrás:', error);
    }
  }

  function closeCatalogPanels() {
    [
      'closeProfileModal', 'closeCartModal', 'closeFavoritesModal',
      'closePortalModal', 'closeCheckoutFormModal', 'closeOptionsModal',
      'closeFullImageModal', 'closeMobileFilters'
    ].forEach(name => {
      try { if (typeof window[name] === 'function') window[name](); } catch (_) {}
    });
    ['modal-product-options','modal-full-image','modal-profile','modal-cart','modal-favorites','modal-portal']
      .forEach(id => document.getElementById(id)?.classList.add('hidden'));
    document.body.classList.remove('profile-open','portal-open','mobile-filters-open');
  }

  function returnToCatalogStart() {
    // El catálogo es una sola vista: Atrás cierra cualquier detalle/panel y vuelve arriba.
    closeCatalogPanels();
    const url = new URL(window.location.href);
    url.searchParams.delete('producto');
    url.searchParams.delete('cupissa_open_portal');
    const cleanUrl = CATALOG_PATH + (url.searchParams.toString() ? `?${url.searchParams}` : '') + (url.hash || '');
    try {
      history.pushState({ ...(history.state || {}), cupissaCustomerBackGuard:true, cupissaCustomerBackGuardPath:CATALOG_PATH }, '', window.location.href);
      history.replaceState({ cupissaCustomerBackGuard:true, cupissaCustomerBackGuardPath:CATALOG_PATH }, '', cleanUrl);
    } catch (_) {}
    if (typeof window.goToCatalogHome === 'function') {
      window.goToCatalogHome();
    } else {
      window.scrollTo({ top:0, left:0, behavior:'auto' });
    }
    window.scrollTo({ top:0, left:0, behavior:'auto' });
  }

  // Cada ficha recomendada añade un nivel; Atrás vuelve exactamente a la anterior.
  let activeProduct = null;
  let traversing = false;
  let productDepth = 0;
  let lastExitAttempt = 0;
  let closingProductStack = false;
  const catalogScroll = { y: 0 };
  if (!isEmbedded && isCatalogPage() && !history.state?.cupissaExitGuard) {
    history.replaceState({cupissaCatalogHome:true}, '', location.href);
    history.pushState({cupissaExitGuard:true}, '', location.href);
  }
  window.cupissaRememberProductNavigation = productId => {
    if (!isCatalogPage() || traversing) return;
    const modal = document.getElementById('modal-product-options');
    if (!modal || modal.classList.contains('hidden')) catalogScroll.y = window.scrollY;
    if (activeProduct === String(productId)) return;
    const url = `/producto/${encodeURIComponent(String(productId))}/`;
    const state = { cupissaProductModal: true, cupissaProductId: String(productId) };
    productDepth++;
    state.cupissaProductDepth = productDepth;
    history.pushState(state, '', url);
    activeProduct = String(productId);
  };
  window.cupissaForgetProductNavigation = () => {
    if (traversing || !activeProduct) return;
    activeProduct = null;
    if (productDepth) {
      const steps = productDepth;
      productDepth = 0;
      closingProductStack = true;
      history.go(-steps);
    }
  };
  window.addEventListener('popstate', event => {
    if (isEmbedded) {
      try { window.parent.postMessage({ type:'CUPISSA_BACK_TO_CATALOG_HOME' }, window.location.origin); } catch (_) {}
      return;
    }
    if (isCatalogPage()) {
      traversing = true;
      const wasProduct = !!activeProduct || closingProductStack;
      if (event.state?.cupissaProductModal && event.state?.cupissaProductId) {
        activeProduct = String(event.state.cupissaProductId);
        productDepth = Number(event.state.cupissaProductDepth || 1);
        if (typeof window.openOptionsModal === 'function') window.openOptionsModal(activeProduct);
      } else {
        activeProduct = null;
        productDepth = 0;
        closeCatalogPanels();
        if (wasProduct) {
          closingProductStack = false;
          traversing = false;
          requestAnimationFrame(() => window.scrollTo({ top: catalogScroll.y, behavior:'instant' }));
          return;
        }
        if (event.state?.cupissaFilterRoute) { traversing = false; return; }
        const now = Date.now();
        if (now - lastExitAttempt < 2200) {
          window.close();
          if (!window.closed) history.go(-2);
          lastExitAttempt = 0;
        } else {
          lastExitAttempt = now;
          const toast = document.createElement('div');
          toast.textContent = 'Haz clic de nuevo en Atrás para salir';
          Object.assign(toast.style, {position:'fixed',bottom:'110px',left:'50%',transform:'translateX(-50%)',background:'#111827',color:'white',padding:'12px 18px',borderRadius:'14px',zIndex:'2147483646',fontSize:'13px',textAlign:'center'});
          document.body.appendChild(toast);
          setTimeout(() => toast.remove(), 2200);
          history.pushState({cupissaCatalogHome:true,cupissaFilterRoute:true}, '', location.href);
        }
      }
      traversing = false;
      requestAnimationFrame(() => window.scrollTo({ top: catalogScroll.y, behavior: 'instant' }));
      return;
    }
    // Producto individual, Perfil, Portal, Checkout y demás páginas vuelven al catálogo.
    window.location.replace(CATALOG_PATH);
  });

  if (!isEmbedded) {
    window.addEventListener('message', event => {
      if (event.origin !== window.location.origin || event.data?.type !== 'CUPISSA_BACK_TO_CATALOG_HOME') return;
      if (isCatalogPage()) returnToCatalogStart();
    });
  }
  window.addEventListener('pageshow', installBackGuard);
  window.addEventListener('load', installBackGuard, { once:true });
  installBackGuard();
})();
