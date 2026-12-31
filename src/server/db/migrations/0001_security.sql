-- Who may read and write each row.
--
-- The app signs in to Postgres as the owner, and then steps down to `rukn_app` for every piece of work that
-- belongs to a company. That role sees one company, sees private rows only for HR or for the person
-- themselves, and cannot change a locked payroll. If the app forgets a check, the database still says no.

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'rukn_app') THEN
    CREATE ROLE rukn_app NOLOGIN;
  END IF;
END $$;--> statement-breakpoint
GRANT rukn_app TO CURRENT_USER;--> statement-breakpoint

CREATE SCHEMA app;--> statement-breakpoint
CREATE FUNCTION app.company_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.company_id', true), '')::uuid $$;--> statement-breakpoint
CREATE FUNCTION app.employee_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.employee_id', true), '')::uuid $$;--> statement-breakpoint
CREATE FUNCTION app.is_hr() RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT coalesce(current_setting('app.is_hr', true), '') = 'on' $$;--> statement-breakpoint
GRANT USAGE ON SCHEMA app, public TO rukn_app;--> statement-breakpoint

-- Grants. The four tables in the second line are append-only: no UPDATE and no DELETE, for anyone.
-- `accounts`, `sessions`, `invites` and `rate_limits` are missing on purpose: this role cannot read them.
GRANT SELECT, INSERT, UPDATE, DELETE ON departments, employees, employee_private, salaries, file_receipts,
  leave_requests, leave_days, holidays, pay_items TO rukn_app;--> statement-breakpoint
GRANT SELECT, INSERT ON leave_adjustments, payrolls, payslips, history TO rukn_app;--> statement-breakpoint
GRANT SELECT, UPDATE ON companies TO rukn_app;--> statement-breakpoint
GRANT USAGE ON SEQUENCE history_id_seq TO rukn_app;--> statement-breakpoint

-- 1. One company at a time.
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY same_company ON companies USING (id = (SELECT app.company_id()));--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['departments', 'employees', 'employee_private', 'salaries', 'file_receipts',
    'leave_requests', 'leave_days', 'leave_adjustments', 'holidays', 'pay_items', 'payrolls', 'payslips', 'history']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY same_company ON %I USING (company_id = (SELECT app.company_id()))', t);
  END LOOP;

  -- 2. Pay and personal details: HR, and the person themselves.
  FOREACH t IN ARRAY ARRAY['employee_private', 'salaries', 'file_receipts', 'leave_adjustments', 'pay_items', 'payslips']
  LOOP
    EXECUTE format('CREATE POLICY own_or_hr ON %I AS RESTRICTIVE FOR SELECT
      USING ((SELECT app.is_hr()) OR employee_id = (SELECT app.employee_id()))', t);
  END LOOP;

  -- 3. Only HR writes company records. A restrictive policy narrows the one above, it never widens it.
  FOREACH t IN ARRAY ARRAY['departments', 'employees', 'employee_private', 'salaries', 'file_receipts',
    'leave_adjustments', 'holidays', 'pay_items', 'payrolls', 'payslips']
  LOOP
    EXECUTE format('CREATE POLICY hr_inserts ON %I AS RESTRICTIVE FOR INSERT WITH CHECK ((SELECT app.is_hr()))', t);
    EXECUTE format('CREATE POLICY hr_updates ON %I AS RESTRICTIVE FOR UPDATE USING ((SELECT app.is_hr()))', t);
    EXECUTE format('CREATE POLICY hr_deletes ON %I AS RESTRICTIVE FOR DELETE USING ((SELECT app.is_hr()))', t);
  END LOOP;
END $$;--> statement-breakpoint
CREATE POLICY hr_updates ON companies AS RESTRICTIVE FOR UPDATE USING ((SELECT app.is_hr()));--> statement-breakpoint

-- 4. A leave request says why someone is away, so colleagues cannot read it. `leave_days` says only that
--    they are away. The whole company may read that, once it is approved.
CREATE POLICY own_reports_or_hr ON leave_requests AS RESTRICTIVE USING (
  (SELECT app.is_hr())
  OR employee_id = (SELECT app.employee_id())
  OR employee_id IN (SELECT e.id FROM employees e WHERE e.manager_id = (SELECT app.employee_id()))
);--> statement-breakpoint

CREATE POLICY colleagues_see_approved_days ON leave_days AS RESTRICTIVE FOR SELECT USING (
  approved
  OR (SELECT app.is_hr())
  OR employee_id = (SELECT app.employee_id())
  OR employee_id IN (SELECT e.id FROM employees e WHERE e.manager_id = (SELECT app.employee_id()))
);--> statement-breakpoint
CREATE POLICY own_reports_or_hr_book ON leave_days AS RESTRICTIVE FOR INSERT WITH CHECK (
  (SELECT app.is_hr())
  OR employee_id = (SELECT app.employee_id())
  OR employee_id IN (SELECT e.id FROM employees e WHERE e.manager_id = (SELECT app.employee_id()))
);--> statement-breakpoint
CREATE POLICY hr_or_manager_approves ON leave_days AS RESTRICTIVE FOR UPDATE USING (
  (SELECT app.is_hr())
  OR employee_id IN (SELECT e.id FROM employees e WHERE e.manager_id = (SELECT app.employee_id()))
);--> statement-breakpoint
CREATE POLICY own_reports_or_hr_free ON leave_days AS RESTRICTIVE FOR DELETE USING (
  (SELECT app.is_hr())
  OR employee_id = (SELECT app.employee_id())
  OR employee_id IN (SELECT e.id FROM employees e WHERE e.manager_id = (SELECT app.employee_id()))
);--> statement-breakpoint

-- 5. Everyone's actions are recorded, and only HR reads the record.
CREATE POLICY hr_reads ON history AS RESTRICTIVE FOR SELECT USING ((SELECT app.is_hr()));--> statement-breakpoint

-- A row can only point at a person of the same company. Foreign keys do not look at row-level security, so
-- the company has to be part of the key.
ALTER TABLE employees ADD CONSTRAINT employees_company_id_id UNIQUE (company_id, id);--> statement-breakpoint
ALTER TABLE departments ADD CONSTRAINT departments_company_id_id UNIQUE (company_id, id);--> statement-breakpoint
ALTER TABLE leave_requests ADD CONSTRAINT leave_requests_company_id_id UNIQUE (company_id, id);--> statement-breakpoint
ALTER TABLE employees
  ADD CONSTRAINT same_company_manager FOREIGN KEY (company_id, manager_id)
    REFERENCES employees (company_id, id) ON DELETE SET NULL (manager_id),
  ADD CONSTRAINT same_company_department FOREIGN KEY (company_id, department_id)
    REFERENCES departments (company_id, id) ON DELETE SET NULL (department_id);--> statement-breakpoint
ALTER TABLE leave_days ADD CONSTRAINT same_company_request FOREIGN KEY (company_id, request_id)
  REFERENCES leave_requests (company_id, id) ON DELETE CASCADE;--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['employee_private', 'salaries', 'file_receipts', 'leave_requests', 'leave_days',
    'leave_adjustments', 'pay_items', 'payslips', 'accounts', 'invites']
  LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT same_company_employee FOREIGN KEY (company_id, employee_id)
      REFERENCES employees (company_id, id) ON DELETE CASCADE', t);
  END LOOP;
END $$;--> statement-breakpoint

-- Facts that can never be true.
ALTER TABLE leave_requests
  ADD CONSTRAINT starts_before_it_ends CHECK (start_date <= end_date),
  ADD CONSTRAINT nobody_answers_their_own CHECK (answered_by <> employee_id),
  ADD CONSTRAINT known_status CHECK (status IN ('waiting', 'approved', 'declined', 'cancelled'));--> statement-breakpoint
ALTER TABLE employees
  ADD CONSTRAINT not_their_own_manager CHECK (manager_id <> id),
  ADD CONSTRAINT leaves_after_joining CHECK (end_date >= hire_date);--> statement-breakpoint
ALTER TABLE salaries
  ADD CONSTRAINT pay_is_not_negative CHECK (basic >= 0 AND allowances >= 0 AND coalesce(insurance_wage, 0) >= 0);--> statement-breakpoint
ALTER TABLE pay_items ADD CONSTRAINT value_is_positive CHECK (value > 0);--> statement-breakpoint
ALTER TABLE accounts ADD CONSTRAINT known_role CHECK (role IN ('admin', 'manager', 'employee'));--> statement-breakpoint
ALTER TABLE companies ADD CONSTRAINT extra_days_are_extra CHECK (extra_leave_days >= 0);
