/* CUPISSA WEB | URLs de filtros dinámicas. No se usa en la app. */
(()=>{
 'use strict';
 const reserved=new Set(['catalogo','producto','perfil','checkout','portal-pagos','credito-cupissa','terminos-credito','politicas-anticipos','tratamiento-datos','terminos-y-condiciones','politica-de-datos-personales','politica-de-compras-y-garantias','politica-y-condiciones-de-alquileres','pago-resultado','offline','assets','shared','scripts','temporada','mundo','promociones','categoria','subcategoria']);
 const slug=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
 const valid=s=>/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)&&s.length<=150;
 function parse(path,search=''){
  const params=new URLSearchParams(search),parts=path.replace(/\/index\.html$/i,'/').split('/').filter(Boolean);
  const result={mundo:'',categoria:'',subcategoria:'',temporada:'',q:params.get('q')||'',view:'home'};
  if(parts[0]==='catalogo')parts.shift();
  if(parts[0]==='promociones'&&parts.length===1){result.view='promociones';return result;}
  if(parts[0]==='temporada'){result.temporada=parts[1]||'';}
  else {
   const explicitWorld=parts[0]==='mundo';
   if(explicitWorld)parts.shift();
   const si=parts.length>=3 && parts[parts.length-2]==='temporada' ? parts.length-2 : -1;
   if(si>=0){result.temporada=parts[si+1]||'';parts.splice(si);}
   if(!explicitWorld && parts[0]==='categoria'){
    parts.shift();result.categoria=parts.shift()||'';
    if(parts[0]==='subcategoria')parts.shift();
    result.subcategoria=parts.shift()||'';
   }else if(!explicitWorld && parts[0]==='subcategoria'){
    result.subcategoria=parts[1]||'';
   }else {
    result.mundo=parts.shift()||'';
    if(parts.length>=2 && parts[0]==='subcategoria'){parts.shift();result.subcategoria=parts.shift()||'';}
    else if(parts.length>=2 && parts[0]==='categoria'){
     parts.shift();result.categoria=parts.shift()||'';
     if(parts[0]==='subcategoria')parts.shift();
     result.subcategoria=parts.shift()||'';
    }else{result.categoria=parts.shift()||'';result.subcategoria=parts.shift()||'';}
   }
  }
  for(const k of ['mundo','categoria','subcategoria','temporada']){if(params.has(k))result[k]=params.get(k);result[k]=slug(result[k]);if(!valid(result[k]))result[k]='';}
  return result;
 }
 function build(s){
  const w=slug(s.mundo),c=slug(s.categoria),sub=slug(s.subcategoria),t=slug(s.temporada),parts=[];
  if(s.view==='promociones')return '/promociones';
  const markers=new Set(['categoria','subcategoria','temporada']);
  if(w){
   if(reserved.has(w))parts.push('mundo');parts.push(w);
   if(c){
    if(markers.has(c)){parts.push('categoria',c);if(sub)parts.push('subcategoria',sub);}
    else{parts.push(c);if(sub)parts.push(sub);}
   }else if(sub)parts.push('subcategoria',sub);
  }else if(c){parts.push('categoria',c);if(sub)parts.push('subcategoria',sub);}
  else if(sub)parts.push('subcategoria',sub);
  if(t)parts.push('temporada',t);
  const suffix=new URLSearchParams();
  if(s.q)suffix.set('q',s.q);
  return (parts.length?'/'+parts.join('/'):'/catalogo/')+(suffix.size?'?'+suffix:'');
 }
 function fromLocation(){
  const u=new URL(location.href),fallback=u.searchParams.get('ruta_catalogo');
  if(fallback){u.searchParams.delete('ruta_catalogo');return parse(fallback,u.search);}
  return parse(u.pathname,u.search);
 }
 window.cupissaCatalogRoutePage=true;
 const initial=fromLocation();
 // GitHub Pages sirve el catálogo de respaldo para rutas creadas entre publicaciones.
 if(new URLSearchParams(location.search).has('ruta_catalogo')){
  const u=new URL(location.href);u.searchParams.delete('ruta_catalogo');
  const clean=new URL(build(initial),location.origin);
  for(const [k,v] of u.searchParams)if(!['mundo','categoria','subcategoria','temporada','q'].includes(k))clean.searchParams.set(k,v);
  clean.hash=u.hash;history.replaceState({...history.state,cupissaFilterRoute:true},'',clean.pathname+clean.search+clean.hash);
 }
 window.CupissaCatalogRoutes={slug,parse,build,fromLocation,initial,reserved};
})();
