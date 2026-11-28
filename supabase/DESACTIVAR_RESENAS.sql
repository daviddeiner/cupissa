-- CUPISSA: impide nuevas reseñas desde clientes públicos o sesiones de clientes.
-- Conserva las reseñas históricas; no elimina datos ni modifica pedidos.
BEGIN;
DO $$
BEGIN
  IF to_regprocedure('public.cupissa_publicar_resena(uuid,text,integer,text)') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.cupissa_publicar_resena(uuid,text,integer,text) FROM PUBLIC, anon, authenticated';
  END IF;
  IF to_regclass('public.cupissa_resenas_verificadas') IS NOT NULL THEN
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.cupissa_resenas_verificadas FROM PUBLIC, anon, authenticated';
  END IF;
END $$;
COMMIT;
NOTIFY pgrst, 'reload schema';
