-- Phase 1, workstream E: till core, schema (docs/architecture/phase1.md 3E).
-- Shifts and the cash drawer, cash movements, Z reports (gap-free per venue),
-- void columns on order lines, payments.shift_id, and the FBiH setting that
-- makes staff type the receipt number from the venue's certified fiscal device.

CREATE TABLE public.shifts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
    register_name text NOT NULL DEFAULT 'main',
    opened_at timestamptz NOT NULL DEFAULT now(),
    opened_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    opening_float_minor bigint NOT NULL DEFAULT 0,
    closed_at timestamptz,
    closed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    expected_cash_minor bigint,
    counted_cash_minor bigint,
    difference_minor bigint,
    close_note text,
    status text NOT NULL DEFAULT 'open',
    idempotency_key text NOT NULL,
    CONSTRAINT shifts_status_check CHECK (status IN ('open', 'closed')),
    CONSTRAINT shifts_register_name_check CHECK (char_length(btrim(register_name)) BETWEEN 1 AND 40),
    CONSTRAINT shifts_opening_float_minor_check CHECK (opening_float_minor >= 0),
    CONSTRAINT shifts_counted_cash_minor_check CHECK (counted_cash_minor IS NULL OR counted_cash_minor >= 0),
    CONSTRAINT shifts_closed_check CHECK ((status = 'closed') = (closed_at IS NOT NULL)),
    CONSTRAINT shifts_venue_idempotency_key_key UNIQUE (venue_id, idempotency_key)
);
-- One open shift per register.
CREATE UNIQUE INDEX shifts_one_open_per_register ON public.shifts (venue_id, register_name) WHERE status = 'open';
CREATE INDEX idx_shifts_venue_opened ON public.shifts (venue_id, opened_at DESC);

CREATE TABLE public.cash_movements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_id uuid NOT NULL REFERENCES public.shifts(id),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
    kind text NOT NULL,
    amount_minor bigint NOT NULL,
    reason text NOT NULL,
    by_user uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    at timestamptz NOT NULL DEFAULT now(),
    idempotency_key text NOT NULL,
    CONSTRAINT cash_movements_kind_check CHECK (kind IN ('pay_in', 'pay_out', 'drop')),
    CONSTRAINT cash_movements_amount_minor_check CHECK (amount_minor > 0),
    CONSTRAINT cash_movements_reason_check CHECK (nullif(btrim(reason), '') IS NOT NULL),
    CONSTRAINT cash_movements_venue_idempotency_key_key UNIQUE (venue_id, idempotency_key)
);
CREATE INDEX idx_cash_movements_shift ON public.cash_movements (shift_id, at);

CREATE TABLE public.z_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
    business_day date NOT NULL,
    z_number integer NOT NULL,
    shift_ids uuid[] NOT NULL DEFAULT '{}',
    totals jsonb NOT NULL,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT z_reports_z_number_check CHECK (z_number > 0),
    CONSTRAINT z_reports_totals_check CHECK (jsonb_typeof(totals) = 'object'),
    CONSTRAINT z_reports_venue_day_key UNIQUE (venue_id, business_day),
    CONSTRAINT z_reports_venue_number_key UNIQUE (venue_id, z_number)
);

ALTER TABLE public.order_items
  ADD COLUMN voided_quantity integer NOT NULL DEFAULT 0,
  ADD COLUMN voided_at timestamptz,
  ADD COLUMN voided_by uuid,
  ADD COLUMN void_reason text,
  ADD CONSTRAINT order_items_voided_quantity_check CHECK (voided_quantity >= 0 AND voided_quantity <= quantity),
  ADD CONSTRAINT order_items_voided_by_fkey FOREIGN KEY (voided_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_shift_id_fkey FOREIGN KEY (shift_id) REFERENCES public.shifts(id);
CREATE INDEX idx_payments_shift ON public.payments (shift_id) WHERE shift_id IS NOT NULL;

-- FBiH / Brčko: the sale is rung up on the venue's own certified fiscal device;
-- with this on, recording a sale needs that device's receipt number.
ALTER TABLE public.restaurant_settings
  ADD COLUMN require_fiscal_number boolean NOT NULL DEFAULT false;

-- Shifts, cash movements and Z reports: written only by the till functions.
CREATE TRIGGER ab_guard_ledger BEFORE INSERT OR DELETE OR UPDATE ON public.shifts
  FOR EACH ROW EXECUTE FUNCTION public.guard_ledger_write();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.shifts
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();
CREATE TRIGGER aa_inherit_venue BEFORE INSERT OR UPDATE ON public.cash_movements
  FOR EACH ROW EXECUTE FUNCTION public.inherit_venue('shifts', 'shift_id');
CREATE TRIGGER ab_guard_ledger BEFORE INSERT OR DELETE OR UPDATE ON public.cash_movements
  FOR EACH ROW EXECUTE FUNCTION public.guard_ledger_write();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.cash_movements
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();
CREATE TRIGGER ab_guard_ledger BEFORE INSERT OR DELETE OR UPDATE ON public.z_reports
  FOR EACH ROW EXECUTE FUNCTION public.guard_ledger_write();
CREATE TRIGGER ac_venue_access BEFORE INSERT OR DELETE OR UPDATE ON public.z_reports
  FOR EACH ROW EXECUTE FUNCTION public.guard_venue_access();

ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.z_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read shifts" ON public.shifts FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read cash movements" ON public.cash_movements FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
CREATE POLICY "Staff read Z reports" ON public.z_reports FOR SELECT TO authenticated
  USING (venue_id = (SELECT public.current_venue()) AND (SELECT public.can_staff(public.current_venue())));
REVOKE ALL ON TABLE public.shifts FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.cash_movements FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.z_reports FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.shifts TO authenticated;
GRANT SELECT ON TABLE public.cash_movements TO authenticated;
GRANT SELECT ON TABLE public.z_reports TO authenticated;
GRANT ALL ON TABLE public.shifts TO service_role;
GRANT ALL ON TABLE public.cash_movements TO service_role;
GRANT ALL ON TABLE public.z_reports TO service_role;
