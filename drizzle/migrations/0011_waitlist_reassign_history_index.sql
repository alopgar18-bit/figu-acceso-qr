CREATE INDEX IF NOT EXISTS idx_people_name_key ON public.people (public.person_name_key(first_name, last_name));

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

  with w as materialized (
    select ep.id, public.person_name_key(pe.first_name, pe.last_name) as key
      from public.event_participants ep
      join public.people pe on pe.id = ep.person_id
     where ep.session_id = _session and ep.status = 'lista_espera'
  ),
  keys as materialized (
    select distinct key from w
  ),
  h as (
    select ks.key,
           count(distinct ep.session_id) filter (where ep.status = 'lista_espera') as waits,
           bool_or(ep.status in ('aprobado','aceptado_pendiente_envio','invitacion_enviada','pendiente_confirmacion','confirmado','qr_generado','acceso_validado','no_presentado')) as had,
           bool_or(ep.status = 'cancelado_asistente') as canc
      from keys ks
      join public.people pe on public.person_name_key(pe.first_name, pe.last_name) = ks.key
      join public.event_participants ep on ep.person_id = pe.id
     where ep.event_id = _event and ep.session_id <> _session
     group by ks.key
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