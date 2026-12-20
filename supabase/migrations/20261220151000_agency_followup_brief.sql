-- Extend only the existing owner-only table. No public grants or new messages.
alter table public.agency_followups
  add column whatsapp_brief jsonb,
  add column review_at timestamptz,
  add constraint agency_whatsapp_only check (
    whatsapp_brief is null or (
      channel='whatsapp' and jsonb_typeof(whatsapp_brief)='object'
      and (whatsapp_brief - array['business','area','need','budget','start']::text[])='{}'::jsonb
      and octet_length(whatsapp_brief::text)<=2048
    )
  ),
  add constraint agency_review_stage check (review_at is null or stage='contacted');
