-- Solo si la columna no existe. No asigna pedidos ni modifica datos de clientes.
ALTER TABLE public.pedidos_web
ADD COLUMN IF NOT EXISTS cliente_web_id uuid REFERENCES public.clientes_web(id);
