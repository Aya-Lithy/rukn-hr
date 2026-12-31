-- Nobody approves their own leave, HR included. The app asks `can()` first. This holds when it forgets to.
CREATE POLICY only_others_answer ON leave_requests AS RESTRICTIVE FOR INSERT WITH CHECK (
  employee_id IS DISTINCT FROM (SELECT app.employee_id()) OR status = 'waiting'
);--> statement-breakpoint
CREATE POLICY only_others_answer_later ON leave_requests AS RESTRICTIVE FOR UPDATE WITH CHECK (
  employee_id IS DISTINCT FROM (SELECT app.employee_id()) OR status IN ('waiting', 'cancelled')
);--> statement-breakpoint

-- HR counts approved leave again when a holiday moves, and that can be HR's own leave too.
CREATE POLICY only_others_approve_days ON leave_days AS RESTRICTIVE FOR INSERT WITH CHECK (
  NOT approved OR (SELECT app.is_hr()) OR employee_id IS DISTINCT FROM (SELECT app.employee_id())
);--> statement-breakpoint

-- `rukn_app` has no grant on these four. Some hosts give their own API roles access to every new table, so
-- the rows are locked as well. There is no policy, so only the owner, who signs people in, can read them.
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE invites ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
