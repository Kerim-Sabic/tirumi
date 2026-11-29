-- Is this database set up? One row of facts to read after provisioning
-- (docs/new-restaurant-database.md, "Check it"). It changes nothing.
SELECT
  (SELECT string_agg(format('%s (%s%s)', v.name, v.slug, CASE WHEN v.is_live THEN '' ELSE ', not live' END), ', ' ORDER BY v.slug)
     FROM public.venues v) AS venues,
  (SELECT string_agg(s.print_header, ', ' ORDER BY s.id) FROM public.restaurant_settings s) AS ticket_headers,
  (SELECT count(*) FROM public.tables) AS tables,
  (SELECT count(*) FROM public.menu_items m WHERE m.deleted_at IS NULL) AS dishes,
  (SELECT count(*) FROM public.user_roles r WHERE r.role = 'admin' AND r.venue_id IS NULL) AS owners,
  public.staff_push_url() AS database_calls_functions_at,
  EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') AS pg_net_on,
  CASE WHEN to_regclass('cron.job') IS NULL THEN 0
       ELSE (xpath('/row/n/text()', query_to_xml('SELECT count(*) AS n FROM cron.job WHERE active', false, true, '')))[1]::text::int
  END AS scheduled_jobs,
  EXISTS (SELECT 1 FROM storage.buckets b WHERE b.id = 'menu-images' AND b.public) AS photo_bucket;
