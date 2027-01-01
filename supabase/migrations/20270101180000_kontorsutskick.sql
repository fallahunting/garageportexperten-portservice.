-- GPE Service: status för utskick till kontoret. Lägger bara till en ny tabell.
begin;
create table public.service_office_mail (
  job_id text primary key references public.service_jobs(id) on delete cascade,
  org_id text not null references public.organizations(id),
  status text not null default 'not_sent' check (status in ('not_sent','sending','sent','failed')),
  attempts integer not null default 0,
  attempted_at timestamptz,
  error text,
  protocol_sent_at timestamptz,
  summary_sent_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.service_office_mail enable row level security;
revoke all on public.service_office_mail from anon, authenticated;
grant select on public.service_office_mail to authenticated;  -- bara servern skriver
grant all on public.service_office_mail to service_role;
create policy gpe_shared_login_read on public.service_office_mail for select to authenticated
  using ((auth.jwt() ->> 'email') = 'martin.olsson@garageportexperten.se');
commit;
