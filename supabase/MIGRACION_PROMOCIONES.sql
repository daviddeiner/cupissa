-- Ejecutar una vez antes de publicar. Conserva los descuentos existentes.
begin;
update public.productos p
set mundo = r.mundo, mundos = r.mundos,
    categoria = r.categoria, categorias = r.categorias,
    subcategoria = r.subcategoria, subcategorias = r.subcategorias,
    temporada = r.temporada, temporadas = r.temporadas
from public.productos old
cross join lateral jsonb_populate_record(null::public.productos,
    jsonb_build_object('mundo','Promociones','mundos',jsonb_build_array('Promociones'),
    'categoria','Promociones','categorias',jsonb_build_array('Promociones'),
    'subcategoria','Promociones','subcategorias',jsonb_build_array('Promociones'),
    'temporada','Promociones','temporadas',jsonb_build_array('Promociones'))) r
where p.id = old.id and lower(trim(old.temporada)) = 'black friday'
  and lower(trim(coalesce(old.mundo,''))) = 'general'
  and lower(trim(coalesce(old.categoria,''))) = 'general'
  and coalesce(trim(old.subcategoria),'') = '';
-- Otras clasificaciones reales se conservan; renombrar únicamente el nombre de la temporada.
update public.productos p
set temporada = r.temporada, temporadas = r.temporadas
from public.productos old
cross join lateral jsonb_populate_record(null::public.productos,
    jsonb_build_object('temporada',case when lower(trim(old.temporada)) = 'black friday' then 'Promociones' else old.temporada end,
    'temporadas',case when jsonb_typeof(to_jsonb(old.temporadas)) = 'array' then
      (select coalesce(jsonb_agg(case when lower(trim(v)) = 'black friday' then 'Promociones' else v end order by n),'[]'::jsonb)
       from jsonb_array_elements_text(to_jsonb(old.temporadas)) with ordinality as t(v,n))
      else to_jsonb(old.temporadas) end)) r
where p.id = old.id and (lower(trim(old.temporada)) = 'black friday'
  or exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(to_jsonb(old.temporadas))='array' then to_jsonb(old.temporadas) else '[]'::jsonb end) v where lower(trim(v)) = 'black friday'));
commit;
