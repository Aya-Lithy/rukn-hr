-- Having people under you is not enough to see why they are away. The account needs the role of a manager too:
-- HR can take that role away and leave the team as it is. `can()` always asked for both.
CREATE FUNCTION app.is_manager() RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT coalesce(current_setting('app.is_manager', true), '') = 'on' $$;--> statement-breakpoint

ALTER POLICY own_reports_or_hr ON leave_requests USING (
  (SELECT app.is_hr())
  OR employee_id = (SELECT app.employee_id())
  OR ((SELECT app.is_manager())
    AND employee_id IN (SELECT e.id FROM employees e WHERE e.manager_id = (SELECT app.employee_id())))
);--> statement-breakpoint
ALTER POLICY colleagues_see_approved_days ON leave_days USING (
  approved
  OR (SELECT app.is_hr())
  OR employee_id = (SELECT app.employee_id())
  OR ((SELECT app.is_manager())
    AND employee_id IN (SELECT e.id FROM employees e WHERE e.manager_id = (SELECT app.employee_id())))
);--> statement-breakpoint
ALTER POLICY own_reports_or_hr_book ON leave_days WITH CHECK (
  (SELECT app.is_hr())
  OR employee_id = (SELECT app.employee_id())
  OR ((SELECT app.is_manager())
    AND employee_id IN (SELECT e.id FROM employees e WHERE e.manager_id = (SELECT app.employee_id())))
);--> statement-breakpoint
ALTER POLICY hr_or_manager_approves ON leave_days USING (
  (SELECT app.is_hr())
  OR ((SELECT app.is_manager())
    AND employee_id IN (SELECT e.id FROM employees e WHERE e.manager_id = (SELECT app.employee_id())))
);--> statement-breakpoint
ALTER POLICY own_reports_or_hr_free ON leave_days USING (
  (SELECT app.is_hr())
  OR employee_id = (SELECT app.employee_id())
  OR ((SELECT app.is_manager())
    AND employee_id IN (SELECT e.id FROM employees e WHERE e.manager_id = (SELECT app.employee_id())))
);--> statement-breakpoint

-- Is this person the last one who runs HR? `rukn_app` cannot read accounts, so this function looks for it, and
-- it answers yes or no and nothing else. It only knows the company of the caller.
--
-- An account of someone with a last day at work does not count, because it stops working on its own.
CREATE FUNCTION app.is_last_hr(who uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT EXISTS (
      SELECT FROM public.accounts a
      WHERE a.company_id = app.company_id() AND a.employee_id = who AND a.role = 'admin'
    ) AND NOT EXISTS (
      SELECT FROM public.accounts a JOIN public.employees e ON e.id = a.employee_id
      WHERE a.company_id = app.company_id() AND a.role = 'admin' AND a.employee_id <> who AND e.end_date IS NULL
    )
  $$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app.is_last_hr(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.is_last_hr(uuid) TO rukn_app;
