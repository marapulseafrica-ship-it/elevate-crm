-- 43: The PIN the owner sets is temporary: staff must choose their own private PIN on first sign-in
alter table public.restaurant_staff add column if not exists must_change_pin boolean not null default true;

create or replace function public.staff_set_pin(p_staff_id uuid, p_pin text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_pin !~ '^\d{4}$' then raise exception 'PIN_MUST_BE_4_DIGITS'; end if;
  update restaurant_staff
     set pin_hash = crypt(p_pin, gen_salt('bf', 8)),
         must_change_pin = true,
         session_version = session_version + 1,
         failed_attempts = 0, locked_until = null
   where id = p_staff_id;
end $$;

-- First sign-in: no current PIN asked (the temporary one was just used). Later: current PIN required.
-- Easy PINs and the old PIN are refused. Other signed-in devices are signed out.
create or replace function public.staff_change_own_pin(p_staff_id uuid, p_current text, p_new text)
returns int language plpgsql security definer set search_path = public, extensions as $$
declare s restaurant_staff;
begin
  select * into s from restaurant_staff where id = p_staff_id and is_active for update;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if p_new !~ '^\d{4}$' then raise exception 'PIN_MUST_BE_4_DIGITS'; end if;
  if p_new ~ '^(\d)\1{3}$' or p_new in ('1234','2345','3456','4567','5678','6789','0123','9876','8765','7654','6543','5432','4321','3210','1212','2580','0852')
    then raise exception 'PIN_TOO_EASY'; end if;
  if not s.must_change_pin and (p_current is null or crypt(p_current, s.pin_hash) <> s.pin_hash)
    then raise exception 'CURRENT_PIN_WRONG'; end if;
  if crypt(p_new, s.pin_hash) = s.pin_hash then raise exception 'PIN_SAME_AS_OLD'; end if;

  update restaurant_staff
     set pin_hash = crypt(p_new, gen_salt('bf', 8)), must_change_pin = false,
         session_version = session_version + 1, failed_attempts = 0, locked_until = null
   where id = s.id;
  return s.session_version + 1;
end $$;
revoke execute on function public.staff_change_own_pin(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.staff_set_pin(uuid, text) from public, anon, authenticated;
grant select (must_change_pin) on public.restaurant_staff to authenticated;
