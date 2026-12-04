-- Phase 12: a student sees their own risk score ONLY after an officer approved the flag and they were notified.
-- Staff read access (staff_select via is_staff) is unchanged; writes stay service-role only.
create policy own_notified_select on public.risk_scores for select to authenticated
  using (student_id = (select auth.uid()) and notified_at is not null);
