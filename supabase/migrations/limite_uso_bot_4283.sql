-- Límite de uso del bot y de las funciones privadas del CRM (#4283).
-- Cada uso (conversación nueva, mensaje, seguimiento, lead que entra) deja una fila con su clave; las edge functions
-- cuentan las de la última hora antes de seguir. Solo las toca el service role: sin políticas y sin permisos para el
-- navegador. Las filas viejas se borran solas cada día.
-- Se puede correr de nuevo.

create table if not exists public.glt_usage (
  id bigserial primary key,
  clave text not null,
  created_at timestamptz not null default now()
);
create index if not exists glt_usage_clave_fecha on public.glt_usage (clave, created_at);

alter table public.glt_usage enable row level security;
revoke all on public.glt_usage from anon, authenticated;

-- Limpieza diaria: con una hora de ventana alcanza guardar dos días
select cron.unschedule('glt-usage-limpieza') where exists (select 1 from cron.job where jobname = 'glt-usage-limpieza');
select cron.schedule('glt-usage-limpieza', '15 3 * * *', $$delete from public.glt_usage where created_at < now() - interval '2 days'$$);
