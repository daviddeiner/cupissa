-- CUPISSA: vinculación por correo normalizado y sincronización de perfiles.
-- Ejecutar como propietario en SQL Editor. Guardar respaldo antes.
-- No toca contraseñas, cupos, créditos, pedidos, IDs, ni usuarios de auth.users.
-- No crea cuentas sin identidad autenticada. Los registros sin pareja permanecen intactos.
-- Si hay duplicados o vínculos contradictorios, se cancela TODO para evitar mezclar clientes.
begin;
lock table public.clientes, public.clientes_web in share row exclusive mode;
alter table public.clientes add column if not exists direccion text;
alter table public.clientes add column if not exists barrio text;
alter table public.clientes add column if not exists ciudad text;
-- cliente_id es el vínculo existente en la aplicación.
alter table public.clientes_web add column if not exists cliente_id uuid references public.clientes(id);
create or replace function public.cupissa_email_norm(v text) returns text language sql immutable set search_path=pg_catalog as $$ select nullif(lower(trim(v)),'') $$;

do $$
begin
 if exists(select 1 from public.clientes group by public.cupissa_email_norm(correo::text) having public.cupissa_email_norm(correo::text) is not null and count(*)>1)
 or exists(select 1 from public.clientes_web group by public.cupissa_email_norm(correo::text) having public.cupissa_email_norm(correo::text) is not null and count(*)>1) then
   raise exception 'Hay correos duplicados en clientes o clientes_web. Revisa duplicados antes de sincronizar.';
 end if;
 if exists(select 1 from public.clientes_web w join public.clientes c on public.cupissa_email_norm(c.correo::text)=public.cupissa_email_norm(w.correo::text) where w.cliente_id is not null and w.cliente_id::text<>c.id::text) then
   raise exception 'Hay vínculos existentes que contradicen el correo. Revisa cliente_id antes de sincronizar.';
 end if;
 if exists(select 1 from public.clientes_web where cliente_id is not null group by cliente_id having count(*)>1) then raise exception 'Más de un perfil web está asociado al mismo cliente.'; end if;
end $$;
-- Retirar solo nuestros triggers para permitir reejecución.
drop trigger if exists cupissa_sync_web_to_legacy on public.clientes_web;
drop trigger if exists cupissa_sync_legacy_to_web on public.clientes;
drop trigger if exists cupissa_sync_web_link on public.clientes_web;
-- Primero se enlazan coincidencias inequívocas por correo.
update public.clientes_web w set cliente_id=c.id from public.clientes c
where public.cupissa_email_norm(w.correo::text)=public.cupissa_email_norm(c.correo::text) and w.cliente_id is distinct from c.id;
-- Copia inicial desde clientes_web a clientes. Los datos vacíos no borran información histórica.
update public.clientes c set
 nombre=coalesce(nullif(trim(concat_ws(' ',w.nombres,w.apellidos)),''),c.nombre),
 telefono=coalesce(nullif(trim(w.telefono::text),''),c.telefono),
 correo=coalesce(public.cupissa_email_norm(w.correo::text),c.correo),
 direccion=coalesce(nullif(trim(w.direccion::text),''),c.direccion),
 barrio=coalesce(nullif(trim(w.barrio::text),''),c.barrio),
 ciudad=coalesce(nullif(trim(w.ciudad::text),''),c.ciudad)
from public.clientes_web w where w.cliente_id=c.id
and public.cupissa_email_norm(w.correo::text)=public.cupissa_email_norm(c.correo::text)
and (c.nombre,c.telefono::text,c.correo::text,c.direccion::text,c.barrio::text,c.ciudad::text) is distinct from
(coalesce(nullif(trim(concat_ws(' ',w.nombres,w.apellidos)),''),c.nombre),coalesce(nullif(trim(w.telefono::text),''),c.telefono::text),coalesce(public.cupissa_email_norm(w.correo::text),c.correo::text),coalesce(nullif(trim(w.direccion::text),''),c.direccion::text),coalesce(nullif(trim(w.barrio::text),''),c.barrio::text),coalesce(nullif(trim(w.ciudad::text),''),c.ciudad::text));
create unique index if not exists cupissa_clientes_correo_unico on public.clientes(public.cupissa_email_norm(correo::text)) where public.cupissa_email_norm(correo::text) is not null;
create unique index if not exists cupissa_clientes_web_correo_unico on public.clientes_web(public.cupissa_email_norm(correo::text)) where public.cupissa_email_norm(correo::text) is not null;
create unique index if not exists cupissa_clientes_web_legacy_unico on public.clientes_web(cliente_id) where cliente_id is not null;

-- El identificador estable prevalece; no volver a enlazar por teléfono ni permitir cambio de cuenta.
create or replace function public.cupissa_sync_web_link_fn() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare matched public.clientes.id%type; verified_email text;
begin
 if tg_op='UPDATE' then
   if old.cliente_id is not null and new.cliente_id is distinct from old.cliente_id then raise exception 'No se puede cambiar el vínculo de un cliente existente.'; end if;
   if new.correo is not distinct from old.correo and new.cliente_id is not distinct from old.cliente_id and new.cliente_id is not null then return new; end if;
 end if;
 -- Una cuenta web autenticada no puede adjudicarse el correo de otra persona.
 if coalesce(auth.role(),'') in ('authenticated','anon') and pg_trigger_depth()=1 and not public.is_cupissa_admin() then
   select public.cupissa_email_norm(email) into verified_email from auth.users where id=auth.uid() and email_confirmed_at is not null;
   if verified_email is null or public.cupissa_email_norm(new.correo::text) is distinct from verified_email then raise exception 'El correo del perfil debe coincidir con el correo verificado.'; end if;
 end if;
 if new.cliente_id is null or tg_op='INSERT' or (tg_op='UPDATE' and old.cliente_id is null) then
   select id into matched from public.clientes where public.cupissa_email_norm(correo::text)=public.cupissa_email_norm(new.correo::text);
   if new.cliente_id is not null and matched is distinct from new.cliente_id then raise exception 'El correo no corresponde al cliente enlazado.'; end if;
   if new.cliente_id is null then new.cliente_id=matched; end if;
 end if;
 return new;
end $$;
create trigger cupissa_sync_web_link before insert or update of correo,cliente_id on public.clientes_web for each row execute function public.cupissa_sync_web_link_fn();

create or replace function public.cupissa_sync_web_to_legacy_fn() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if current_setting('cupissa.sync_direction',true)='legacy_to_web' or new.cliente_id is null then return new; end if;
 if tg_op='UPDATE' then
   if (new.nombres,new.apellidos,new.telefono,new.correo,new.direccion,new.barrio,new.ciudad,new.cliente_id) is not distinct from (old.nombres,old.apellidos,old.telefono,old.correo,old.direccion,old.barrio,old.ciudad,old.cliente_id) then return new; end if;
 end if;
 perform set_config('cupissa.sync_direction','web_to_legacy',true);
 update public.clientes c set
 nombre=case when tg_op='INSERT' or new.cliente_id is distinct from old.cliente_id then coalesce(nullif(trim(concat_ws(' ',new.nombres,new.apellidos)),''),c.nombre) when (new.nombres,new.apellidos) is distinct from (old.nombres,old.apellidos) then trim(concat_ws(' ',new.nombres,new.apellidos)) else c.nombre end,
 telefono=case when tg_op='INSERT' or new.cliente_id is distinct from old.cliente_id then coalesce(nullif(trim(new.telefono::text),''),c.telefono) when new.telefono is distinct from old.telefono then new.telefono else c.telefono end,
 correo=case when tg_op='INSERT' or new.cliente_id is distinct from old.cliente_id then coalesce(public.cupissa_email_norm(new.correo::text),c.correo) when new.correo is distinct from old.correo then public.cupissa_email_norm(new.correo::text) else c.correo end,
 direccion=case when tg_op='INSERT' or new.cliente_id is distinct from old.cliente_id then coalesce(new.direccion,c.direccion) when new.direccion is distinct from old.direccion then new.direccion else c.direccion end,
 barrio=case when tg_op='INSERT' or new.cliente_id is distinct from old.cliente_id then coalesce(new.barrio,c.barrio) when new.barrio is distinct from old.barrio then new.barrio else c.barrio end,
 ciudad=case when tg_op='INSERT' or new.cliente_id is distinct from old.cliente_id then coalesce(new.ciudad,c.ciudad) when new.ciudad is distinct from old.ciudad then new.ciudad else c.ciudad end
 where c.id=new.cliente_id;
 perform set_config('cupissa.sync_direction','',true);
 return new;
end $$;
create trigger cupissa_sync_web_to_legacy after insert or update of nombres,apellidos,telefono,correo,direccion,barrio,ciudad,cliente_id on public.clientes_web for each row execute function public.cupissa_sync_web_to_legacy_fn();

create or replace function public.cupissa_sync_legacy_to_web_fn() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare full_name text; first_name text; last_name text;
begin
 if current_setting('cupissa.sync_direction',true)='web_to_legacy' then return new; end if;
 full_name=trim(coalesce(new.nombre::text,''));first_name=split_part(full_name,' ',1);last_name=trim(substr(full_name,length(first_name)+1));
 if tg_op='INSERT' then
   perform set_config('cupissa.sync_direction','legacy_to_web',true);
   update public.clientes_web w set cliente_id=new.id where w.cliente_id is null and public.cupissa_email_norm(w.correo::text)=public.cupissa_email_norm(new.correo::text);
   perform set_config('cupissa.sync_direction','',true);
   return new;
 end if;
 if (new.nombre,new.telefono,new.correo,new.direccion,new.barrio,new.ciudad) is not distinct from (old.nombre,old.telefono,old.correo,old.direccion,old.barrio,old.ciudad) then return new; end if;
 perform set_config('cupissa.sync_direction','legacy_to_web',true);
 update public.clientes_web w set
 nombres=case when new.nombre is distinct from old.nombre and full_name<>'' then first_name else w.nombres end,
 apellidos=case when new.nombre is distinct from old.nombre and full_name<>'' then last_name else w.apellidos end,
 telefono=case when new.telefono is distinct from old.telefono then new.telefono::text else w.telefono end,
 correo=case when new.correo is distinct from old.correo then public.cupissa_email_norm(new.correo::text) else w.correo end,
 direccion=case when new.direccion is distinct from old.direccion then new.direccion else w.direccion end,
 barrio=case when new.barrio is distinct from old.barrio then new.barrio else w.barrio end,
 ciudad=case when new.ciudad is distinct from old.ciudad then new.ciudad else w.ciudad end
 where w.cliente_id=new.id;
 perform set_config('cupissa.sync_direction','',true);
 return new;
end $$;
create trigger cupissa_sync_legacy_to_web after insert or update of nombre,telefono,correo,direccion,barrio,ciudad on public.clientes for each row execute function public.cupissa_sync_legacy_to_web_fn();

-- Datos de pedidos nuevos y cambios explícitos de contacto desde el administrador.
-- Se exige coincidencia de correo y el ID estable del perfil; nunca se vincula por teléfono.
create table if not exists public.cupissa_sync_clientes_incidencias (
 id bigint generated always as identity primary key,
 pedido_id text not null,
 registrado_en timestamptz not null default now(),
 motivo text not null
);
alter table public.cupissa_sync_clientes_incidencias enable row level security;
revoke all on public.cupissa_sync_clientes_incidencias from public, anon, authenticated;
create or replace function public.cupissa_sync_contacto_pedido_fn() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare perfil public.clientes_web%rowtype;
begin
 if tg_op='UPDATE' then
   if (new.telefono,new.direccion,new.barrio,new.ciudad) is not distinct from (old.telefono,old.direccion,old.barrio,old.ciudad) then return new; end if;
 end if;
 select * into perfil from public.clientes_web where id::text=new.cliente_id::text;
 if not found or perfil.cliente_id is null or public.cupissa_email_norm(to_jsonb(new)->>'correo_cliente') is null or public.cupissa_email_norm(to_jsonb(new)->>'correo_cliente') is distinct from public.cupissa_email_norm(perfil.correo::text) then
   insert into public.cupissa_sync_clientes_incidencias(pedido_id,motivo) values(new.id::text,'El perfil no está vinculado o el correo no coincide. Revisar sin fusionar cuentas.');return new;
 end if;
 begin
   if tg_op='INSERT' then
     update public.clientes_web set telefono=coalesce(nullif(trim(new.telefono::text),''),telefono),direccion=coalesce(nullif(trim(new.direccion::text),''),direccion),barrio=coalesce(nullif(trim(new.barrio::text),''),barrio),ciudad=coalesce(nullif(trim(new.ciudad::text),''),ciudad) where id=perfil.id;
   else
     update public.clientes_web set telefono=case when new.telefono is distinct from old.telefono then new.telefono::text else telefono end,direccion=case when new.direccion is distinct from old.direccion then new.direccion else direccion end,barrio=case when new.barrio is distinct from old.barrio then new.barrio else barrio end,ciudad=case when new.ciudad is distinct from old.ciudad then new.ciudad else ciudad end where id=perfil.id;
   end if;
 exception when others then
   insert into public.cupissa_sync_clientes_incidencias(pedido_id,motivo) values(new.id::text,'No se sincronizó el contacto; revisar restricciones de datos. SQLSTATE: '||SQLSTATE);
 end;
 return new;
end $$;
drop trigger if exists cupissa_sync_contacto_pedido on public.pedidos_web;
create trigger cupissa_sync_contacto_pedido after insert or update of telefono,direccion,barrio,ciudad on public.pedidos_web for each row execute function public.cupissa_sync_contacto_pedido_fn();
-- Los triggers se ejecutan internamente; no se exponen como RPC públicas.
revoke all on function public.cupissa_sync_web_link_fn(),public.cupissa_sync_web_to_legacy_fn(),public.cupissa_sync_legacy_to_web_fn(),public.cupissa_sync_contacto_pedido_fn() from public,anon,authenticated;
commit;
-- Informe de cobertura: cuentas sin perfil contraparte requieren registro/vinculación verificada.
select (select count(*) from public.clientes) as total_clientes,
       (select count(*) from public.clientes_web) as total_clientes_web,
       (select count(*) from public.clientes_web where cliente_id is not null) as vinculados,
       (select count(*) from public.clientes_web where cliente_id is null) as web_sin_vinculo;
