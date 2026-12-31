create schema if not exists extensions;
create extension if not exists vector with schema extensions;
create schema if not exists leek;
revoke all on schema leek from public, anon, authenticated;
create table leek.desk (
 id integer primary key check (id=1), digest text not null,
 owner_id text, until_at timestamptz, revision bigint not null default 0,
 updated timestamptz, body jsonb);
create table leek.events(
 seq bigint generated always as identity primary key, id uuid unique not null, t bigint not null,
 account text not null, kind text not null, payload jsonb not null,
 embedding extensions.vector(8));
create index history on leek.events(kind, account,t);
create table leek.bars(bar text, t bigint, data jsonb not null,primary key(bar,t));
create table leek.samples(t bigint primary key, data jsonb not null);
alter table leek.desk enable row level security;
alter table leek.events enable row level security;
alter table leek.bars enable row level security;
alter table leek.samples enable row level security;
revoke all on all tables in schema leek from public, anon, authenticated;

-- Provision the single row separately with a SHA-256 digest of a random 256-bit worker credential.
create or replace function public.leek_worker(credential text, instance text, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog,extensions as $$
declare d leek.desk; r jsonb; e jsonb;
begin
 if not exists (select 1 from leek.desk where id=1 and digest=encode(sha256(convert_to(credential,'UTF8')),'hex'))
 then raise insufficient_privilege; end if;
 if op='segment' then
  -- Bounded index range. No full archive aggregate on the worker path.
  return (with page as (
   select t from leek.bars where bar=args->>'bar' and t>coalesce((args->>'cursor')::bigint,0)
   order by t limit 40000
  ), dates as (select t,lag(t,1,(args->>'cursor')::bigint) over(order by t) prev from page)
  select jsonb_build_object('oldest',min(t),'latest',max(t),'n',count(*),'gap',min(t) filter(where
   case when args->>'bar'='1Mutc' then to_timestamp(t/1000) at time zone 'UTC' > (to_timestamp(prev/1000) at time zone 'UTC')+interval '1 month'
   else t-prev>(args->>'ms')::bigint end)) from dates);
 elsif op='archive' then
  -- Count stored intervals first. Only scan for individual holes on a mismatch.
  return (with spans(bar,ms) as (values ('1m',60000),('3m',180000),('5m',300000),('15m',900000),
    ('30m',1800000),('1H',3600000),('2H',7200000),('4H',14400000),('12Hutc',43200000),
    ('1Dutc',86400000),('1Wutc',604800000),('1Mutc',null::int)),
  summary as (select bar,min(t) oldest,max(t) latest,count(*) n from leek.bars group by bar),
  counts as (select bar,ms,n,oldest,latest,case when ms is null then
    (extract(year from age(to_timestamp(latest/1000) at time zone 'UTC',to_timestamp(oldest/1000) at time zone 'UTC'))*12+
     extract(month from age(to_timestamp(latest/1000) at time zone 'UTC',to_timestamp(oldest/1000) at time zone 'UTC'))+1)::bigint-n
    else (latest-oldest)/ms+1-n end missing from summary join spans using(bar))
  select coalesce(jsonb_object_agg(c.bar,jsonb_build_object('n',n,'oldest',oldest,'latest',latest,'missing',missing,
    'gap',case when missing>0 then (select t from (select t,lag(t) over(order by t) prev from leek.bars b where b.bar=c.bar) w
       where case when ms is null then to_timestamp(t/1000) at time zone 'UTC' > (to_timestamp(prev/1000) at time zone 'UTC')+interval '1 month'
       else t-prev>ms end order by t desc limit 1) end)), '{}'::jsonb) from counts c);
 elsif op='history' then
  return (select coalesce(jsonb_agg(x),'[]'::jsonb) from
   (select seq,id,t,account as k,kind as type,payload as value,case when args->>'kind'='close' and account='P' then embedding::text end as cached_vector from leek.events
    where seq>coalesce((args->>'after')::bigint,0) and (args->>'kind' is null or kind=args->>'kind')
    order by seq limit 250) x);
 elsif op='similar' then
  return (select coalesce(jsonb_agg(x),'[]'::jsonb) from
   (select t,payload->>'id' as id,payload->'net' as net,embedding <-> (args->>'vector')::vector as distance
   from leek.events where account='P' and kind='close' and t<(args->>'before')::bigint
   and embedding is not null and payload->>'quality'='sampled' order by distance limit 8) x);
 elsif op='candles' then
  return (select coalesce(jsonb_agg(x.data order by x.t),'[]'::jsonb) from
   (select t,data from leek.bars where bar=args->>'bar' and t<=(args->>'end')::bigint order by t desc limit 500) x);
 end if;
 select * into d from leek.desk where id=1 for update;
 if instance is null or length(instance)<10 or
 (d.owner_id is distinct from instance and d.until_at>clock_timestamp()) then raise exception 'worker leased'; end if;
 if op='claim' then
  update leek.desk set owner_id=instance, until_at=clock_timestamp()+interval '30 seconds' where id=1;
  return jsonb_build_object('rev',d.revision,'state',d.body);
 end if;
 if d.owner_id is distinct from instance or d.until_at<=clock_timestamp() or (args->>'rev')::bigint is distinct from d.revision then raise exception 'stale writer'; end if;
 if op='release' then
  update leek.desk set until_at=clock_timestamp() where id=1;
  return 'true'::jsonb;
 end if;
 if op<>'save' or args->'state' is null then raise exception 'invalid operation';end if;
 for e in select * from jsonb_array_elements(args->'events') loop
  insert into leek.events(id,t,account,kind,payload,embedding)
  values ((e->>'id')::uuid,(e->>'t')::bigint,e->>'k',e->>'type',e->'value',(e->'value'->>'vector')::vector);
 end loop;
 insert into leek.bars(bar,t,data)
 select b->>0,(b->1->>0)::bigint,b->1 from jsonb_array_elements(args->'bars') b on conflict do nothing;
 if args->>'sample' is not null then
  insert into leek.samples values ((args->'sample'->>'t')::bigint,args->'sample') on conflict do nothing;
  delete from leek.samples where t<extract(epoch from now()-interval '48 hours')*1000;
 end if;
 update leek.desk set until_at=clock_timestamp()+interval '30 seconds',updated=clock_timestamp(),
  revision=revision+1,body=args->'state' where id=1;
 return to_jsonb(d.revision+1);
end $$;
revoke all on function public.leek_worker(text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.leek_worker(text,text,text,jsonb) to anon;
