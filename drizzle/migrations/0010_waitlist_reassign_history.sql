CREATE OR REPLACE FUNCTION public.person_name_key(_first text, _last text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  select
    regexp_replace(regexp_replace(regexp_replace(normalize(lower(coalesce(_first,'')), NFD), '[\u0300-\u036f]', '', 'g'), '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g')
    || '|' ||
    regexp_replace(regexp_replace(regexp_replace(normalize(lower(regexp_replace(coalesce(_last,''), '\s+VIS\s+\d+$', '', 'i')), NFD), '[\u0300-\u036f]', '', 'g'), '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g')
$function$;

CREATE OR REPLACE FUNCTION public.waitlist_reassign_history(_session uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  _event uuid;
  _result jsonb;
begin
  if auth.uid() is null or not public.has_any_role(auth.uid(), array['superadmin','admin_figurarte','coordinador']::public.app_role[]) then
    raise exception 'No tienes permisos para esta acción' using errcode = '42501';
  end if;
  select event_id into _event from public.event_sessions where id = _session;
  if _event is null then
    return '[]'::jsonb;
  end if;

  with k as (
    select ep.id, ep.session_id, ep.status, public.person_name_key(pe.first_name, pe.last_name) as key
      from public.event_participants ep
      join public.people pe on pe.id = ep.person_id
     where ep.event_id = _event
  ),
  w as (
    select id, key from k where session_id = _session and status = 'lista_espera'
  ),
  h as (
    select key,
           count(distinct session_id) filter (where status = 'lista_espera') as waits,
           bool_or(status in ('aprobado','aceptado_pendiente_envio','invitacion_enviada','pendiente_confirmacion','confirmado','qr_generado','acceso_validado','no_presentado')) as had,
           bool_or(status = 'cancelado_asistente') as canc
      from k
     where session_id <> _session
     group by key
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', w.id,
           'waits', coalesce(h.waits, 0),
           'had', coalesce(h.had, false),
           'cancelled', coalesce(h.canc, false))), '[]'::jsonb)
    into _result
    from w left join h on h.key = w.key;
  return _result;
end
$function$;

REVOKE ALL ON FUNCTION public.waitlist_reassign_history(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waitlist_reassign_history(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_reassign_history(uuid) TO service_role;