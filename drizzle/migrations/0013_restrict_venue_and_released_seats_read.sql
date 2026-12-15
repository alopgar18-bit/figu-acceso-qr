DROP POLICY IF EXISTS "Personal autenticado consulta butacas liberadas" ON public.released_seats;
CREATE POLICY "released_seats_staff_select" ON public.released_seats
  FOR SELECT TO authenticated
  USING (
    (select public.is_admin((select auth.uid())))
    OR public.has_event_assignment((select auth.uid()), event_id, 'coordinador'::assignment_role)
  );

DROP POLICY IF EXISTS "venue_plans_select_authenticated" ON public.venue_plans;
CREATE POLICY "venue_plans_staff_select" ON public.venue_plans
  FOR SELECT TO authenticated
  USING (
    id IN (
      SELECT es.venue_plan_id FROM public.event_sessions es
      WHERE es.venue_plan_id IS NOT NULL
        AND public.can_view_session_seating((select auth.uid()), es.id)
    )
  );

DROP POLICY IF EXISTS "venue_seats_select_authenticated" ON public.venue_seats;
CREATE POLICY "venue_seats_staff_select" ON public.venue_seats
  FOR SELECT TO authenticated
  USING (
    plan_id IN (
      SELECT es.venue_plan_id FROM public.event_sessions es
      WHERE es.venue_plan_id IS NOT NULL
        AND public.can_view_session_seating((select auth.uid()), es.id)
    )
  );

DROP POLICY IF EXISTS "venues_select_authenticated" ON public.venues;
CREATE POLICY "venues_staff_select" ON public.venues
  FOR SELECT TO authenticated
  USING (
    id IN (
      SELECT vp.venue_id FROM public.venue_plans vp
      JOIN public.event_sessions es ON es.venue_plan_id = vp.id
      WHERE public.can_view_session_seating((select auth.uid()), es.id)
    )
  );