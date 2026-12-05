-- Ejecutar una vez en Supabase SQL Editor. No modifica pedidos, clientes ni guías.
begin;
create or replace function public.cupissa_guias_cliente(p_pedido_ids text[])
returns table(pedido_id text)
language sql stable security definer
set search_path = pg_catalog, public
as $$
  with identity as (
    select u.id, lower(btrim(u.email)) as email
    from auth.users u
    where u.id=auth.uid() and u.email_confirmed_at is not null
  ), candidates as (
    select p.id, to_jsonb(p) as j
    from public.pedidos_web p
    join public.cupissa_transportadora g on g.pedido_id=p.id
    where p.id::text=any(p_pedido_ids[1:150])
      and nullif(btrim(g.guia_path),'') is not null
      and exists(select 1 from storage.objects s where s.bucket_id='cupissa-entregas' and s.name=g.guia_path)
  )
  select distinct o.id::text
  from candidates o cross join identity u
  where
    -- Vínculo web explícito: tiene prioridad antes que cualquier otro dato.
    exists (
      select 1 from public.clientes_web w
      where w.id::text=coalesce(nullif(o.j->>'cliente_web_id',''),o.j->>'cliente_id')
        and (w.auth_user_id=u.id or (nullif(u.email,'') is not null and lower(btrim(w.correo::text))=u.email))
    )
    or (
      nullif(o.j->>'cliente_web_id','') is null
      and not exists(select 1 from public.clientes_web w where w.id::text=o.j->>'cliente_id')
      and (
        exists(select 1 from public.clientes_web w
          where nullif(to_jsonb(w)->>'cliente_id','')=o.j->>'cliente_id'
            and (w.auth_user_id=u.id or (nullif(u.email,'') is not null and lower(btrim(w.correo::text))=u.email)))
        or (
          not exists(select 1 from public.clientes_web w where nullif(to_jsonb(w)->>'cliente_id','')=o.j->>'cliente_id')
          and exists(select 1 from public.clientes c where c.id::text=o.j->>'cliente_id'
            and nullif(u.email,'') is not null and lower(btrim(c.correo::text))=u.email)
        )
      )
    )
    or (
      -- Pedidos históricos sin vínculo de identidad resoluble. Nunca usar teléfono.
      nullif(o.j->>'cliente_web_id','') is null
      and nullif(o.j->>'cliente_id','') is null
      and nullif(u.email,'') is not null
      and lower(btrim(coalesce(o.j->>'correo_cliente',o.j->>'email_cliente','')))=u.email
    );
$$;
revoke all on function public.cupissa_guias_cliente(text[]) from public, anon;
grant execute on function public.cupissa_guias_cliente(text[]) to authenticated;
commit;
-- Diagnóstico de solo lectura para CUP0171: demuestra registro y existencia de la imagen.
select p.id, coalesce(to_jsonb(p)->>'codigo',to_jsonb(p)->>'numero_pedido') as pedido,
       p.estado,
       g.pedido_id is not null as guia_registrada,
       exists(select 1 from storage.objects s where s.bucket_id='cupissa-entregas' and s.name=g.guia_path) as foto_existe,
       nullif(to_jsonb(p)->>'cliente_web_id','') is not null as tiene_vinculo_web,
       nullif(to_jsonb(p)->>'cliente_id','') is not null as tiene_vinculo_cliente
from public.pedidos_web p
left join public.cupissa_transportadora g on g.pedido_id=p.id
where coalesce(to_jsonb(p)->>'codigo',to_jsonb(p)->>'numero_pedido')='CUP0171';
