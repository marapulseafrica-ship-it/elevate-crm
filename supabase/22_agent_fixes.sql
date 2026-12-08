-- Evidence trigger runs with owner rights so it can mark the attempt used; agent detection via JWT role
create or replace function public.agent_call_evidence() returns trigger
language plpgsql security definer set search_path = public as $$
declare a agent_call_attempts; d double precision; l agent_leads;
  is_agent boolean := coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', '') in ('authenticated','anon');
begin
  if tg_op = 'INSERT' and is_agent then
    new.call_date := now();
    new.verify_status := 'pending';
    new.verified_by := null; new.verified_at := null; new.reject_reason := null;
    new.evidence := null; new.attempt_id := null; new.away_seconds := null;
    if new.call_type in ('phone','whatsapp') then
      select * into a from agent_call_attempts
        where agent_id = new.agent_id and lead_id = new.lead_id and channel = new.call_type
          and not used and created_at > now() - interval '3 hours'
        order by created_at desc limit 1 for update;
      if a.id is not null then
        new.attempt_id := a.id;
        new.away_seconds := extract(epoch from now() - a.created_at)::int;
        update agent_call_attempts set used = true where id = a.id;
        if new.away_seconds >= 30 then
          new.verify_status := 'auto';
          new.evidence := format('Started from the portal (%s) %s min before logging',
            case when new.call_type = 'phone' then 'Call button' else 'WhatsApp button' end,
            greatest(1, round(new.away_seconds / 60.0)));
        else
          new.evidence := format('Started from the portal but logged after only %s seconds', new.away_seconds);
        end if;
      else
        new.evidence := 'Logged by hand (not started from the portal)';
      end if;
    elsif new.call_type = 'in_person' then
      if new.latitude is not null and new.longitude is not null then
        select * into l from agent_leads where id = new.lead_id;
        if l.latitude is null then
          update agent_leads set latitude = new.latitude, longitude = new.longitude where id = new.lead_id;
          new.verify_status := 'auto';
          new.evidence := format('GPS location recorded (±%s m)', coalesce(round(new.gps_accuracy_m)::text, '?'));
        else
          d := 6371000 * 2 * asin(sqrt(power(sin(radians(new.latitude - l.latitude) / 2), 2)
               + cos(radians(l.latitude)) * cos(radians(new.latitude)) * power(sin(radians(new.longitude - l.longitude) / 2), 2)));
          if d <= 300 then
            new.verify_status := 'auto';
            new.evidence := format('GPS matches earlier visits (%s m away)', round(d));
          else
            new.evidence := format('GPS is %s km from earlier visits to this restaurant', round((d / 1000)::numeric, 1));
          end if;
        end if;
      else
        new.evidence := 'Visit logged without GPS location';
      end if;
    end if;
  end if;
  new.is_verified := new.verify_status in ('auto','verified');
  return new;
end $$;

-- Recount runs with owner rights (agents can't edit qualified_calls themselves)
create or replace function public.update_agent_lead_call_stats() returns trigger
language plpgsql security definer set search_path = public as $$
declare lid uuid := coalesce(new.lead_id, old.lead_id);
begin
  update agent_leads set
    qualified_calls = (select count(distinct (c.call_date at time zone 'Africa/Lusaka')::date)
                       from agent_calls c where c.lead_id = lid
                         and c.outcome not in ('no_answer','voicemail')
                         and c.verify_status in ('auto','verified')),
    last_call_at = (select max(call_date) from agent_calls where lead_id = lid),
    updated_at = now()
  where id = lid;
  return null;
end $$;

-- commission_amount is calculated by the database (10% of performance_fee)
create or replace function public.record_agent_earnings(p_source_ref text, p_restaurant_id uuid, p_plan text, p_amount_zmw numeric)
returns json language plpgsql security definer set search_path = public as $$
declare r restaurants; c agent_conversions; months int; per numeric; start_m date; i int; added int := 0;
begin
  select * into r from restaurants where id = p_restaurant_id;
  if r.referred_by_agent_id is null then return json_build_object('ok', true, 'agent', null); end if;
  if exists (select 1 from agent_earning_events where source_ref = p_source_ref) then
    return json_build_object('ok', true, 'duplicate', true);
  end if;
  select * into c from agent_conversions where restaurant_id = r.id;
  if c.id is null then
    insert into agent_conversions (agent_id, restaurant_id, free_trial_started_at)
    values (r.referred_by_agent_id, r.id, r.referred_at) returning * into c;
  end if;
  if c.activated_at is null then
    update agent_conversions set activated_at = now() where id = c.id;
    update agent_leads set status = 'activated' where id = c.lead_id;
  end if;
  if p_plan <> 'setup_fee' and coalesce(p_amount_zmw, 0) > 0 then
    months := case p_plan when 'starter' then 3 else 1 end;
    per := p_amount_zmw / months;
    select greatest(date_trunc('month', now())::date,
                    coalesce(max(paid_month) + interval '1 month', date_trunc('month', now()))::date)
      into start_m from agent_commission_records where conversion_id = c.id;
    for i in 0..months - 1 loop
      exit when c.paid_months + added >= 5;
      insert into agent_commission_records (conversion_id, agent_id, paid_month, performance_fee, status)
      values (c.id, c.agent_id, (start_m + make_interval(months => i))::date, round(per, 2), 'pending')
      on conflict (conversion_id, paid_month) do nothing;
      added := added + 1;
    end loop;
    update agent_conversions set
      paid_months = (select count(*) from agent_commission_records where conversion_id = c.id),
      total_commission_earned = (select coalesce(sum(commission_amount), 0) from agent_commission_records where conversion_id = c.id)
    where id = c.id;
  end if;
  insert into agent_earning_events (source_ref, restaurant_id, agent_id, kind, amount_zmw)
  values (p_source_ref, r.id, c.agent_id, p_plan, p_amount_zmw);
  return json_build_object('ok', true, 'agent', c.agent_id, 'months_added', added);
end $$;
revoke all on function public.record_agent_earnings(text, uuid, text, numeric) from public, anon, authenticated;
grant execute on function public.record_agent_earnings(text, uuid, text, numeric) to service_role;
