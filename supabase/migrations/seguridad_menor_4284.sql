-- GLT Connect: ajustes menores de seguridad (#4284, revisión del 16 nov).
-- Se puede correr de nuevo.

-- 1) Reasignación automática con tope: un lead sin respuesta pasa a otro asesor como mucho 2 veces. Después deja de
--    rebotar y queda anotado «sin atender» para que lo tome gerencia. Antes, 6 leads sin atender se reasignaban unas
--    70 veces al día. Los leads de demo (is_demo_seed) siguen fuera, como antes.
create or replace function public.sla_reassign()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare r record; n int := 0; newid uuid; veces int;
begin
  for r in select * from leads where seller_id is not null and first_response_at is null and assigned_at < now() - interval '2 hours'
           and stage not in ('ganado','perdido') and not is_demo_seed loop
    select count(*) into veces from lead_events where lead_id = r.id and type = 'reasignado';
    if veces >= 2 then
      if not exists (select 1 from lead_events where lead_id = r.id and type = 'sin_atender') then
        insert into lead_events(lead_id,type,detail) values (r.id,'sin_atender','Sin respuesta después de 2 reasignaciones: lo tiene que tomar gerencia');
      end if;
      continue;
    end if;
    select id into newid from sellers where role='vendedor' and active and id <> r.seller_id order by random() limit 1;
    if newid is null then continue; end if;
    update leads set seller_id = newid, assigned_at = now() where id = r.id;
    insert into lead_events(lead_id,type,detail) values (r.id,'reasignado','Reasignado por falta de respuesta en 2 h');
    n := n + 1;
  end loop;
  return n;
end $function$;

-- 2) Funciones de administrador que el navegador no usa: solo las corren el cron y las edge functions.
--    compute_score se queda para usuarios con sesión porque el CRM la llama al guardar un lead.
revoke execute on function public.sla_reassign() from public, anon, authenticated;
revoke execute on function public.pick_seller(text) from public, anon, authenticated;
revoke execute on function public.compute_score(uuid) from public, anon;

-- 3) Tablas de respaldo del autoshow del 15 oct: ya no se usan (el autoshow corre sobre las tablas as_* desde entonces).
drop table if exists public.as_leads_respaldo_20261015;
drop table if exists public.as_quotes_respaldo_20261015;
drop table if exists public.as_activities_respaldo_20261015;
