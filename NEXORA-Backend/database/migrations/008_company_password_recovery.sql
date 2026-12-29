CREATE TABLE IF NOT EXISTS public.company_password_reset_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  membership_id UUID NOT NULL REFERENCES public.company_memberships(id) ON DELETE CASCADE,
  otp_hash TEXT,
  otp_expires_at TIMESTAMPTZ,
  otp_verified_at TIMESTAMPTZ,
  reset_token_hash TEXT,
  reset_expires_at TIMESTAMPTZ,
  resend_available_at TIMESTAMPTZ,
  attempts SMALLINT NOT NULL DEFAULT 0,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS company_password_reset_challenges_lookup_idx
  ON public.company_password_reset_challenges(company_id,user_id,used_at,revoked_at);

CREATE TABLE IF NOT EXISTS public.company_password_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  action_key VARCHAR(50) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'SUCCESS',
  performed_by_membership_id UUID REFERENCES public.company_memberships(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS company_password_history_user_idx
  ON public.company_password_history(user_id,created_at DESC);
