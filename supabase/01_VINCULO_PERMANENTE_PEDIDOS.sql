-- CUPISSA | Propiedad permanente del pedido. Ejecutar una vez en SQL Editor.
-- No modifica pedidos, estados, importes, datos de entrega ni perfiles existentes.
BEGIN;
CREATE TABLE IF NOT EXISTS public.cupissa_pedido_propietario (
  pedido_id uuid PRIMARY KEY REFERENCES public.pedidos_web(id) ON DELETE CASCADE,
  perfil_id text,
  usuario_id uuid,
  correo_original text,
  vinculado_en timestamptz NOT NULL DEFAULT now(),
  CHECK (perfil_id IS NOT NULL OR usuario_id IS NOT NULL OR correo_original IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS cupissa_pedido_propietario_usuario_idx ON public.cupissa_pedido_propietario(usuario_id);
CREATE INDEX IF NOT EXISTS cupissa_pedido_propietario_correo_idx ON public.cupissa_pedido_propietario(correo_original) WHERE usuario_id IS NULL;
CREATE INDEX IF NOT EXISTS cupissa_pedido_propietario_perfil_idx ON public.cupissa_pedido_propietario(perfil_id);
ALTER TABLE public.cupissa_pedido_propietario ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cupissa_pedido_propietario FROM PUBLIC, anon, authenticated;

-- Resolver únicamente identificadores persistentes; el teléfono no demuestra propiedad.
-- cliente_id puede contener el ID de clientes_web (admin/asesores/checkout) o el legado.
CREATE OR REPLACE FUNCTION public.cupissa_fijar_propietario_pedido(p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  v_perfil public.clientes_web%ROWTYPE;
  v_web text := nullif(btrim(p->>'cliente_web_id'),'');
  v_cliente text := nullif(btrim(p->>'cliente_id'),'');
  v_correo text := nullif(lower(btrim(p->>'correo_cliente')),'');
  v_usuario uuid;
  v_auth_email text;
  v_count integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.cupissa_pedido_propietario WHERE pedido_id=(p->>'id')::uuid) THEN RETURN; END IF;
  -- El ID web explícito tiene prioridad, pero si otro ID web directo contradice no se adjudica.
  IF v_web IS NOT NULL THEN
    SELECT * INTO v_perfil FROM public.clientes_web c WHERE c.id::text=v_web;
    IF NOT FOUND THEN RETURN; END IF;
    IF v_cliente IS NOT NULL AND EXISTS(SELECT 1 FROM public.clientes_web c WHERE c.id::text=v_cliente AND c.id<>v_perfil.id) THEN RETURN; END IF;
    IF v_cliente IS NOT NULL AND v_cliente<>v_perfil.id::text AND v_cliente IS DISTINCT FROM (to_jsonb(v_perfil)->>'cliente_id') THEN
      IF EXISTS(SELECT 1 FROM public.clientes_web c WHERE to_jsonb(c)->>'cliente_id'=v_cliente AND c.id<>v_perfil.id) THEN RETURN; END IF;
    END IF;
  ELSIF v_cliente IS NOT NULL THEN
    SELECT * INTO v_perfil FROM public.clientes_web c WHERE c.id::text=v_cliente;
    IF NOT FOUND THEN
      SELECT count(*) INTO v_count FROM public.clientes_web c WHERE to_jsonb(c)->>'cliente_id'=v_cliente;
      IF v_count>1 THEN RETURN; END IF;
      IF v_count=1 THEN SELECT * INTO v_perfil FROM public.clientes_web c WHERE to_jsonb(c)->>'cliente_id'=v_cliente; END IF;
    END IF;
  END IF;
  -- Sin vínculo identificable, solo recuperar por correo guardado en el pedido si
  -- no hay identificadores contradictorios y existe un único perfil coincidente.
  IF v_perfil.id IS NULL AND v_correo IS NOT NULL AND v_web IS NULL AND v_cliente IS NULL THEN
    SELECT count(*) INTO v_count FROM public.clientes_web c WHERE lower(btrim(c.correo))=v_correo;
    IF v_count=1 THEN SELECT * INTO v_perfil FROM public.clientes_web c WHERE lower(btrim(c.correo))=v_correo; END IF;
  END IF;
  IF v_perfil.id IS NULL THEN RETURN; END IF;
  v_usuario := nullif(to_jsonb(v_perfil)->>'auth_user_id','')::uuid;
  IF v_usuario IS NOT NULL THEN
    SELECT lower(btrim(u.email)) INTO v_auth_email FROM auth.users u WHERE u.id=v_usuario;
  END IF;
  -- El correo del perfil/usuario es independiente del correo de envío del pedido.
  v_correo := coalesce(nullif(v_auth_email,''),nullif(lower(btrim(v_perfil.correo)),''));
  INSERT INTO public.cupissa_pedido_propietario(pedido_id,perfil_id,usuario_id,correo_original)
  VALUES ((p->>'id')::uuid,v_perfil.id::text,v_usuario,v_correo)
  ON CONFLICT(pedido_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.cupissa_fijar_propietario_pedido(jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.cupissa_propietario_al_insertar_pedido()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  PERFORM public.cupissa_fijar_propietario_pedido(to_jsonb(NEW));
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cupissa_propietario_al_insertar_pedido() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS cupissa_fijar_propietario_al_insertar ON public.pedidos_web;
CREATE TRIGGER cupissa_fijar_propietario_al_insertar AFTER INSERT ON public.pedidos_web
FOR EACH ROW EXECUTE FUNCTION public.cupissa_propietario_al_insertar_pedido();

-- Migración de pedidos históricos, sin UPDATE sobre pedidos_web.
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT to_jsonb(p) AS pedido FROM public.pedidos_web p
    WHERE NOT EXISTS(SELECT 1 FROM public.cupissa_pedido_propietario m WHERE m.pedido_id=p.id)
  LOOP PERFORM public.cupissa_fijar_propietario_pedido(r.pedido); END LOOP;
END $$;

-- Si un perfil preexistente se conecta a Auth, sellar sus pedidos una sola vez.
-- No permite que una modificación administrativa del correo reasigne pedidos sellados.
CREATE OR REPLACE FUNCTION public.cupissa_propietario_al_vincular_perfil()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_usuario uuid; v_email text;
BEGIN
  v_usuario := nullif(to_jsonb(NEW)->>'auth_user_id','')::uuid;
  IF v_usuario IS NULL THEN RETURN NEW; END IF;
  SELECT lower(btrim(email)) INTO v_email FROM auth.users WHERE id=v_usuario AND email_confirmed_at IS NOT NULL;
  IF v_email IS NULL THEN RETURN NEW; END IF;
  UPDATE public.cupissa_pedido_propietario m SET usuario_id=v_usuario
  WHERE m.usuario_id IS NULL AND m.perfil_id=NEW.id::text
    AND m.correo_original=v_email;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cupissa_propietario_al_vincular_perfil() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS cupissa_sellado_perfil_pedidos ON public.clientes_web;
CREATE TRIGGER cupissa_sellado_perfil_pedidos AFTER INSERT OR UPDATE ON public.clientes_web
FOR EACH ROW EXECUTE FUNCTION public.cupissa_propietario_al_vincular_perfil();

-- Consulta privada sin parámetros de identidad suministrados por el navegador.
-- Para pedidos anteriores al registro, solo se sella con el correo verificado de Auth.
CREATE OR REPLACE FUNCTION public.cupissa_mis_pedidos_permanentes()
RETURNS SETOF public.pedidos_web LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_uid uuid := auth.uid(); v_email text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Inicia sesión para consultar tus pedidos.'; END IF;
  SELECT lower(btrim(u.email)) INTO v_email FROM auth.users u WHERE u.id=v_uid AND u.email_confirmed_at IS NOT NULL;
  IF nullif(v_email,'') IS NOT NULL THEN
    UPDATE public.cupissa_pedido_propietario m SET usuario_id=v_uid
    WHERE m.usuario_id IS NULL AND m.correo_original=v_email
      AND NOT EXISTS(SELECT 1 FROM public.clientes_web c WHERE c.id::text=m.perfil_id
        AND nullif(to_jsonb(c)->>'auth_user_id','') IS NOT NULL AND (to_jsonb(c)->>'auth_user_id')<>v_uid::text)
      AND (SELECT count(*) FROM public.clientes_web c WHERE lower(btrim(c.correo))=v_email)<=1;
  END IF;
  RETURN QUERY SELECT p.* FROM public.pedidos_web p JOIN public.cupissa_pedido_propietario m ON m.pedido_id=p.id
    WHERE m.usuario_id=v_uid ORDER BY p.created_at DESC,p.id DESC;
END $$;
REVOKE ALL ON FUNCTION public.cupissa_mis_pedidos_permanentes() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cupissa_mis_pedidos_permanentes() TO authenticated;

-- Mantener la autorización de cancelación en el mismo propietario permanente.
CREATE OR REPLACE FUNCTION public.cupissa_cancelar_pedido_cliente(p_pedido_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_pedido public.pedidos_web%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Inicia sesión para continuar.'; END IF;
  SELECT p.* INTO v_pedido FROM public.pedidos_web p
    JOIN public.cupissa_pedido_propietario m ON m.pedido_id=p.id
    WHERE p.id=p_pedido_id AND m.usuario_id=auth.uid() FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido no encontrado en tu cuenta.'; END IF;
  IF upper(trim(v_pedido.estado)) NOT IN ('AGENDADO','PENDIENTE') THEN
    RAISE EXCEPTION 'Ya comenzó la fabricación o este pedido no se puede cancelar.';
  END IF;
  UPDATE public.pedidos_web SET estado='CANCELADO' WHERE id=p_pedido_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.cupissa_cancelar_pedido_cliente(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cupissa_cancelar_pedido_cliente(uuid) TO authenticated;
COMMIT;

-- Diagnóstico: los casos ambiguos o sin identidad persistente no se vinculan por teléfono.
SELECT count(*) AS pedidos_totales,
 count(m.pedido_id) AS pedidos_con_vinculo,
 count(*) FILTER(WHERE m.pedido_id IS NULL) AS pedidos_por_revisar,
 count(*) FILTER(WHERE m.pedido_id IS NOT NULL AND m.usuario_id IS NULL) AS pendientes_de_cuenta_verificada
FROM public.pedidos_web p LEFT JOIN public.cupissa_pedido_propietario m ON m.pedido_id=p.id;
