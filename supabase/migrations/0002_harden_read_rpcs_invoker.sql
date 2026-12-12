-- Upgrade read-only balance/ledger RPCs to SECURITY INVOKER so RLS applies directly
alter function public.get_user_balances() security invoker;
alter function public.get_counterparty_ledger(uuid) security invoker;
