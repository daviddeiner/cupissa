-- Solo ofertas activas creadas en temporada Promociones.
update public.productos
set dias_preparacion = 0, pago_contraentrega = true
where black_friday_pct > 0 and lower(trim(temporada)) = 'promociones';
