-- The scheduled jobs, for a project where pg_cron was not there when the
-- migrations ran (docs/new-restaurant-database.md, "Check it": scheduled_jobs
-- is 0). The migrations schedule these themselves wherever pg_cron exists;
-- this is the same list, to run once after switching pg_cron on. Scheduling
-- a job that is there already replaces it, so running this twice is safe.
-- (supabase/tests/provisioning.test.ts fails if a migration schedules a job
-- that is missing here.)
DO $schedule$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.schedule('tirumi-daily-maintenance', '30 2 * * *', 'SELECT public.run_scheduled_maintenance()');
  PERFORM cron.schedule('tirumi-learning-refresh', '*/15 * * * *', 'SELECT public.run_scheduled_learning_refresh()');
  PERFORM cron.schedule('tirumi-close-tables', '10 3 * * *', 'SELECT public.run_scheduled_table_close()');
  PERFORM cron.schedule('tirumi-reservations', '* * * * *', 'SELECT public.run_scheduled_reservation_sweep()');
  PERFORM cron.schedule('tirumi-reco-measuring', '*/15 * * * *', 'SELECT public.run_scheduled_reco_measuring()');
  PERFORM cron.schedule('tirumi-idempotency-purge', '45 2 * * *', 'SELECT public.idem_purge()');
  PERFORM cron.schedule('tirumi-stock-reset', '*/10 * * * *', 'SELECT public.stock_daily_reset()');
  PERFORM cron.schedule('tirumi-crm', '*/5 * * * *', 'SELECT public.run_scheduled_crm()');
  PERFORM cron.schedule('tirumi-legal-retention', '50 2 * * *', 'SELECT public.run_scheduled_legal_retention()');
  PERFORM cron.schedule('tirumi-pickup-release', '* * * * *', 'SELECT public.run_scheduled_pickup_release()');
  PERFORM cron.schedule('tirumi-print-sweep', '* * * * *', 'SELECT public.run_scheduled_print()');
  PERFORM cron.schedule('tirumi-external-release', '* * * * *', 'SELECT public.run_scheduled_external_release()');
  PERFORM cron.schedule('tirumi-course-timer', '* * * * *', 'SELECT public.run_scheduled_courses()');
  PERFORM cron.schedule('tirumi-waitlist-purge', '*/15 * * * *', 'SELECT public.run_scheduled_waitlist_purge()');
END
$schedule$;
