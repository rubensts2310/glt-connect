-- Autoshow: los intentos de PIN se cuentan por tablet y por asesor, no por IP (#4282).
-- Todas las tablets de un evento suelen compartir la misma red, así que contar por IP dejaba que una tablet bloqueara a
-- todas, y el bloqueo por asesor en todas las tablets dejaba a cualquiera fuera desde una sola. La edge function
-- `autoshow` guarda ahora la tablet y el asesor de cada intento. La tabla sigue sin políticas: solo la toca el service role.
-- Se puede correr de nuevo.

alter table public.as_auth_attempts add column if not exists device_id uuid;
alter table public.as_auth_attempts add column if not exists seller_id uuid;

create index if not exists as_auth_attempts_pin_tablet on public.as_auth_attempts (kind, device_id, seller_id, created_at) where ok = false;
create index if not exists as_auth_attempts_panel on public.as_auth_attempts (kind, created_at) where ok = false;
