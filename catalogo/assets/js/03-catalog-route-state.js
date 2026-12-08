/* Conexión entre URL, filtros existentes, búsqueda y navegación Atrás. */
(()=>{
 const R=window.CupissaCatalogRoutes,defaults={mundo:'TODOS',categoria:'TODAS',subcategoria:'TODAS',temporada:'TODAS'};
 const defs={mundo:['mundos','mundo'],categoria:['categorias','categoria'],subcategoria:['subcategorias','subcategoria'],temporada:['temporadas','temporada']};
 let taxonomy=[],route=R.initial,restoring=false;
 const value=(v,def)=>v===def?'':v;
 function read(){return {mundo:value(activeMundo,'TODOS'),categoria:value(activeCategoria,'TODAS'),subcategoria:value(activeSubcategoria,'TODAS'),temporada:value(activeTemporada,'TODAS'),q:document.getElementById('smart-search-input')?.value.trim()||'',view:document.body.dataset.catalogView||'home'};}
 function resolve(key,slug,rows){
  if(!slug)return defaults[key];const [plural,singular]=defs[key];
  for(const p of rows){const v=cupissaFilterValues(p,plural,singular).find(x=>R.slug(x)===slug);if(v)return v;}
  return slug.replace(/-/g,' ').toUpperCase();
 }
 function match(p,key,v){return !v||cupissaFilterValues(p,...defs[key]).some(x=>R.slug(x)===R.slug(v));}
 function restoreValues(){
  const rows=[...taxonomy,...rawProducts];
  activeMundo=resolve('mundo',route.mundo,rows);
  const wr=rows.filter(p=>match(p,'mundo',route.mundo));
  activeCategoria=resolve('categoria',route.categoria,wr);
  activeSubcategoria=resolve('subcategoria',route.subcategoria,wr.filter(p=>match(p,'categoria',route.categoria)));
  activeTemporada=resolve('temporada',route.temporada,rows);
 }
 function updateMeta(){
  const s=read(),names=[s.mundo,s.categoria,s.subcategoria,s.temporada].filter(Boolean);
  const title=s.view==='promociones'?'Promociones | Cupissa':names.length?names.map(x=>x.charAt(0)+x.slice(1).toLowerCase()).join(' · ')+' | Cupissa':'Cupissa | Catálogo';
  if(names.length||s.view==='promociones') document.title=title;else document.title=originalTitle;
  const canonical=document.querySelector('link[rel=canonical]');if(canonical)canonical.href=new URL(R.build({...s,q:''}),location.origin).href;
 }
 const originalTitle=document.title;
 function commit(mode='push'){
  if(restoring)return;
  const s=read();route={...s,mundo:R.slug(s.mundo),categoria:R.slug(s.categoria),subcategoria:R.slug(s.subcategoria),temporada:R.slug(s.temporada)};
  const next=R.build(s),current=location.pathname+location.search;
  if(next!==current)history[mode==='replace'?'replaceState':'pushState']({cupissaFilterRoute:true},'',next);
  else history.replaceState({...history.state,cupissaFilterRoute:true},'',location.href);
  updateMeta();
 }
 function applyRoute(s,refresh){
  restoring=true;route=s;restoreValues();
  const input=document.getElementById('smart-search-input');if(input)input.value=s.q||'';
  if(typeof cupissaSetCatalogView==='function'){cupissaSetCatalogView(s.view||'home');if(typeof setMobileNavSection==='function')setMobileNavSection(s.view||'home');}
  displayLimit=CUPISSA_PRODUCT_BATCH_SIZE;
  if(refresh){renderFilters();applyFiltersAndSearch();window.cupissaPrioritizeActiveCatalog?.();if(s.view==='promociones'&&typeof renderPromocionesSection==='function')renderPromocionesSection();}
  restoring=false;updateMeta();
 }
 window.cupissaFilterRouteMatches=(values,target)=>values.some(v=>R.slug(v)===R.slug(target));
 window.cupissaFilterTaxonomy=()=>taxonomy.length?[...taxonomy,...rawProducts]:rawProducts;
 window.cupissaSetFilterTaxonomy=rows=>{taxonomy=Array.isArray(rows)?rows:[];restoreValues();updateMeta();};
 window.cupissaFilterRouteCommit=commit;
 window.cupissaFilterHref=(kind,label)=>{
  const s=read(),v=kind==='mundo'?label==='TODOS'?'':label:label==='TODAS'?'':label;
  s[kind]=v;if(kind==='mundo'){s.categoria='';s.subcategoria='';}if(kind==='categoria')s.subcategoria='';s.view='home';return R.build(s);
 };
 window.cupissaResetFilterRoute=(view='home')=>{applyRoute({mundo:'',categoria:'',subcategoria:'',temporada:'',q:'',view},true);commit();};
 window.addEventListener('popstate',e=>{if(e.state?.cupissaProductModal||location.pathname.startsWith('/producto/'))return;const next=R.fromLocation();if(R.build(next)!==R.build(route))applyRoute(next,true);});
 applyRoute(route,false);
 history.replaceState({...history.state,cupissaFilterRoute:true},'',location.href);
})();
