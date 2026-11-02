-- PassPal 023: schools the owner confirmed are duplicates. "Alhikmah" is Al-Hikmah University, Ilorin, and the two
-- Kafanchan nursing colleges are one school. admin_merge_school checks is_admin(), so this runs as the first admin,
-- for this transaction only. Safe to re-run.
do $$
declare v_admin uuid; v_ahu uuid; v_kaf uuid;
begin
  select user_id into v_admin from public.admins limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  select id into v_ahu from public.schools where name = 'Al-Hikmah University, Ilorin' and status = 'active';
  if v_ahu is not null then
    perform public.admin_merge_school(s.id, v_ahu) from public.schools s where s.name = 'Alhikmah' and s.status = 'pending';
  end if;
  select id into v_kaf from public.schools where name = 'college of nursing sciences and midwifery kafanchan, Kaduna' and status = 'pending';
  if v_kaf is not null then
    perform public.admin_merge_school(s.id, v_kaf) from public.schools s where s.name = 'college of nursing and midwifery Kafanchan' and s.status = 'pending';
  end if;
  perform set_config('request.jwt.claims', '', true);
end $$;
