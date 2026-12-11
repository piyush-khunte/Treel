-- =============================================================================
-- 20261211_personal_reviews_columns.sql — QA fixes TREEL-QA-006 / TREEL-QA-008
--
-- /api/personal/reviews now uses Supabase `personal_reviews` as its source of truth
-- (GET reads it, DELETE checks the author's delete token against it). It needs:
--   * delete_token_hash  — SHA-256 of the author's delete token (never returned publicly)
--   * media_url / media_type — the photo/video attached by the reviewer
--   * created_at         — used for ordering and the displayed date
-- Run in: Supabase Dashboard → SQL Editor. Safe to run more than once.
-- RUN THIS BEFORE DEPLOYING the reviews route change, or review submissions will fail.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.personal_reviews (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  email       text,
  vehicle     text,
  rating      integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title       text NOT NULL,
  body        text NOT NULL,
  verified    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.personal_reviews ADD COLUMN IF NOT EXISTS delete_token_hash text;
ALTER TABLE public.personal_reviews ADD COLUMN IF NOT EXISTS media_url text;
ALTER TABLE public.personal_reviews ADD COLUMN IF NOT EXISTS media_type text DEFAULT 'image';
ALTER TABLE public.personal_reviews ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Anonymous reviews are not purchase-verified.
ALTER TABLE public.personal_reviews ALTER COLUMN verified SET DEFAULT false;

-- Service-role only (see 20261125_lockdown_rls.sql).
ALTER TABLE public.personal_reviews ENABLE ROW LEVEL SECURITY;

-- Optional: earlier anonymous reviews were stored with verified = true although no
-- purchase was checked. Uncomment to remove their "Verified Purchase" badge.
-- UPDATE public.personal_reviews SET verified = false WHERE verified = true;

COMMIT;
