-- The release calendar is shown before sign-in as well: on the home page and
-- at /releases. It holds only what is coming out and when (from Metron,
-- CC BY-SA 4.0), nothing about any member, so visitors may read it too.

create policy "Visitors can read the release calendar"
  on public.release_weeks for select to anon
  using (true);

grant select on public.release_weeks to anon;
