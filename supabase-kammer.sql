-- Einmalig im Supabase-Projekt „Öffentlich“ ausführen (SQL Editor), damit die Kammer-Gruppen
-- gemeinsam abgeglichen werden. Ohne diese Tabelle läuft die App nur auf dem Gerät.
create table if not exists public.kammer_bestand (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.kammer_bestand enable row level security;

-- Gleiche Regel wie bei der Lager-App: jeder mit der Adresse darf lesen und schreiben.
create policy "kammer lesen" on public.kammer_bestand for select using (true);
create policy "kammer anlegen" on public.kammer_bestand for insert with check (true);
create policy "kammer aendern" on public.kammer_bestand for update using (true) with check (true);
