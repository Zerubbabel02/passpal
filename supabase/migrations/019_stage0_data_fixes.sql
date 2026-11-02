-- PassPal 019: data fixes from the beta feedback (Stage 0). NOT YET APPLIED: these change what live students
-- see, so they run only when the owner approves going live. Safe to re-run.
-- Held back until someone confirms them: whether "Alhikmah" is Al-Hikmah University, whether CONKAF and CONSKAF
-- are one college, moving the one ATBU student on "Surgery", and hiding ATBU's clinical teaching departments.

-- ATBU's own list had Surgery but not the degree students are admitted to.
insert into public.departments (school_id, faculty, name)
select s.id, 'Medical Sciences', 'Medicine and Surgery' from public.schools s
 where s.slug = 'abubakar-tafawa-balewa-university-bauchi'
   and not exists (select 1 from public.departments d where d.school_id = s.id and lower(d.name) = 'medicine and surgery');

-- Schools requested twice: everything moves to the official entry. admin_merge_school checks is_admin(), so this
-- runs as the first admin, for this transaction only.
do $$
declare v_admin uuid; v_to uuid; r record;
begin
  select user_id into v_admin from public.admins limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  for r in select * from (values ('Kaduna State University', 'Kaduna State University, Kaduna'), ('Gombe State University', 'Gombe State University, Gombe')) as x(dup, official) loop
    select id into v_to from public.schools where name = r.official and status = 'active';
    if v_to is not null then
      perform public.admin_merge_school(s.id, v_to) from public.schools s where s.name = r.dup and s.status = 'pending';
    end if;
  end loop;
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Department requests. Three already exist on the common list under another spelling: move the student there.
do $$
declare r record; v_from uuid; v_to uuid; v_name text;
begin
  for r in select * from (values ('information tech', 'Information Technology'), ('Cybersecurity', 'Cyber Security'), ('human physiology', 'Physiology')) as x(dup, target) loop
    for v_from in select id from public.departments where name = r.dup and status = 'pending' and school_id is not null loop
      select id, name into v_to, v_name from public.departments where school_id is null and name = r.target and status = 'active';
      if v_to is not null then
        update public.profiles set department_id = v_to, department = v_name where department_id = v_from;
        update public.class_roles set department_id = v_to where department_id = v_from;
        update public.rep_applications set department_id = v_to where department_id = v_from;
        update public.library_items set department_id = v_to where department_id = v_from;
        update public.departments set status = 'rejected' where id = v_from;
      end if;
    end loop;
  end loop;
end $$;

-- The other three are real: approve them, with tidy capitals.
update public.departments set status = 'active', name = 'Biotechnology' where name = 'biotechnology' and status = 'pending';
update public.departments set status = 'active', name = 'Forensic Science' where name = 'Forensic science' and status = 'pending';
update public.departments set status = 'active' where name = 'Mass Communication and Media Studies' and status = 'pending';
update public.profiles p set department = d.name from public.departments d where p.department_id = d.id and p.department is distinct from d.name;

-- The test tutor can never answer: take it off the public list (the Tutors tab hides "rejected") and close the
-- requests other people sent it, so nobody keeps waiting.
update public.tutors t set verification_status = 'rejected'
  from public.profiles p where p.id = t.id and p.email ilike '%@example.com';
update public.bookings b set status = 'declined'
  from public.profiles t, public.profiles s
 where t.id = b.tutor_id and s.id = b.student_id and b.status = 'requested'
   and t.email ilike '%@example.com' and s.email not ilike '%@example.com';
