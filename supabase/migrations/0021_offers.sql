-- Longbox: offers and messages on a listing.
--
-- A member can offer a price for another member's listed book. The seller
-- accepts, declines or names another price; the buyer can accept that price,
-- offer again or withdraw. Each offer carries its own message thread, so the
-- two can settle payment and shipping without sharing an email or phone
-- number. Longbox handles no money.
--
-- One thread per buyer per book. The book is not a foreign key, and its title
-- is kept, so a thread still reads properly after the book is sold or removed.
-- Members can only read; every change goes through the functions below, which
-- check who is asking and what state the offer is in.

create type public.offer_status as enum ('open', 'countered', 'accepted', 'declined', 'withdrawn');

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null,
  seller_id uuid not null references public.profiles on delete cascade,
  buyer_id uuid not null references public.profiles on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  issue text not null,
  -- The asking price when the offer was first made, for reference.
  ask_cents integer,
  -- The buyer's offer, and the seller's price in answer to it, if any.
  amount_cents integer not null check (amount_cents between 100 and 100000000),
  counter_cents integer check (counter_cents is null or counter_cents between 100 and 100000000),
  status public.offer_status not null default 'open',
  -- Who acted last, and when each side last looked: what is new to whom.
  last_by uuid not null,
  buyer_seen_at timestamptz,
  seller_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (book_id, buyer_id),
  check (buyer_id <> seller_id)
);
create index offers_seller_idx on public.offers (seller_id, updated_at desc);
create index offers_buyer_idx on public.offers (buyer_id, updated_at desc);

create table public.offer_messages (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.offers on delete cascade,
  sender_id uuid not null references public.profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index offer_messages_offer_idx on public.offer_messages (offer_id, created_at);

alter table public.offers enable row level security;
alter table public.offer_messages enable row level security;

create policy "Buyer and seller can see their offer"
  on public.offers for select to authenticated
  using ((select auth.uid()) in (buyer_id, seller_id));

create policy "Buyer and seller can read their messages"
  on public.offer_messages for select to authenticated
  using (exists (select 1 from public.offers o where o.id = offer_id and (select auth.uid()) in (o.buyer_id, o.seller_id)));

revoke all on public.offers, public.offer_messages from anon, authenticated;
grant select on public.offers, public.offer_messages to authenticated;

-- Makes an offer on a listed book, or changes the member's standing offer on
-- it. An optional note becomes the first message. Returns the offer's id.
create function public.make_offer(p_book uuid, p_cents integer, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  b record;
  oid uuid;
begin
  if me is null then raise exception 'Sign in first'; end if;
  select id, owner_id, title, issue, case when for_sale then ask_cents end as ask
    into b from public.books where id = p_book and (for_sale or for_trade);
  if not found then raise exception 'That book is no longer listed'; end if;
  if b.owner_id = me then raise exception 'That is your own listing'; end if;
  if p_cents is null or p_cents < 100 or p_cents > 100000000 then raise exception 'Offer $1.00 or more'; end if;

  insert into public.offers (book_id, seller_id, buyer_id, title, issue, ask_cents, amount_cents, last_by, buyer_seen_at)
  values (p_book, b.owner_id, me, b.title, b.issue, b.ask, p_cents, me, now())
  on conflict (book_id, buyer_id) do update
    set amount_cents = excluded.amount_cents, counter_cents = null, status = 'open',
        last_by = me, updated_at = now(), buyer_seen_at = now()
    where public.offers.status <> 'accepted'
  returning id into oid;
  if oid is null then raise exception 'That offer has already been accepted'; end if;

  if nullif(btrim(coalesce(p_note, '')), '') is not null then
    insert into public.offer_messages (offer_id, sender_id, body) values (oid, me, left(btrim(p_note), 1000));
  end if;
  return oid;
end;
$$;

-- The seller accepts, declines or counters an open offer. The buyer accepts
-- the seller's price, or withdraws.
create function public.offer_respond(p_offer uuid, p_action text, p_cents integer default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  o public.offers;
begin
  select * into o from public.offers where id = p_offer for update;
  if not found or me is null or me not in (o.buyer_id, o.seller_id) then raise exception 'No such offer'; end if;

  if me = o.seller_id then
    if o.status <> 'open' then raise exception 'That offer is not waiting on you'; end if;
    if p_action = 'accept' then
      update public.offers set status = 'accepted', last_by = me, updated_at = now(), seller_seen_at = now() where id = o.id;
    elsif p_action = 'decline' then
      update public.offers set status = 'declined', last_by = me, updated_at = now(), seller_seen_at = now() where id = o.id;
    elsif p_action = 'counter' then
      if p_cents is null or p_cents < 100 or p_cents > 100000000 then raise exception 'Name a price of $1.00 or more'; end if;
      update public.offers set status = 'countered', counter_cents = p_cents, last_by = me, updated_at = now(), seller_seen_at = now() where id = o.id;
    else
      raise exception 'Unknown action';
    end if;
  else
    if p_action = 'accept' and o.status = 'countered' then
      update public.offers set status = 'accepted', amount_cents = o.counter_cents, last_by = me, updated_at = now(), buyer_seen_at = now() where id = o.id;
    elsif p_action = 'withdraw' and o.status in ('open', 'countered') then
      update public.offers set status = 'withdrawn', last_by = me, updated_at = now(), buyer_seen_at = now() where id = o.id;
    else
      raise exception 'That offer is not waiting on you';
    end if;
  end if;
end;
$$;

-- Adds a message to an offer's thread.
create function public.offer_say(p_offer uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  o public.offers;
  said text := left(btrim(coalesce(p_body, '')), 1000);
begin
  select * into o from public.offers where id = p_offer for update;
  if not found or me is null or me not in (o.buyer_id, o.seller_id) then raise exception 'No such offer'; end if;
  if said = '' then raise exception 'Write a message first'; end if;
  insert into public.offer_messages (offer_id, sender_id, body) values (o.id, me, said);
  update public.offers
    set last_by = me, updated_at = now(),
        buyer_seen_at = case when me = o.buyer_id then now() else buyer_seen_at end,
        seller_seen_at = case when me = o.seller_id then now() else seller_seen_at end
    where id = o.id;
end;
$$;

-- Marks an offer as looked at by the member asking.
create function public.offer_seen(p_offer uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.offers
    set buyer_seen_at = case when (select auth.uid()) = buyer_id then now() else buyer_seen_at end,
        seller_seen_at = case when (select auth.uid()) = seller_id then now() else seller_seen_at end
    where id = p_offer and (select auth.uid()) in (buyer_id, seller_id);
$$;

revoke all on function public.make_offer(uuid, integer, text), public.offer_respond(uuid, text, integer), public.offer_say(uuid, text), public.offer_seen(uuid) from public, anon;
grant execute on function public.make_offer(uuid, integer, text), public.offer_respond(uuid, text, integer), public.offer_say(uuid, text), public.offer_seen(uuid) to authenticated;
