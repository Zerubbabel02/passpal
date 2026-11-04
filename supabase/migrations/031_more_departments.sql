-- PassPal 031: departments students said were missing (4 Nov 2026). Safe to re-run.
-- ATBU's own list (migration 010) came from the department links on atbu.edu.ng, which are behind the university:
-- the Faculty of Computing page still shows only Computer Science, though ATBU's 2025 staff advert lists six
-- departments there, and Agricultural Economics and Agricultural Extension are now separate departments.
-- Sources: atbu.edu.ng, ATBU's 2025 recruitment advert, the JAMB brochure for ATBU.

insert into public.departments (school_id, faculty, name)
select s.id, d.faculty, d.name
from public.schools s, (values
  ('Agriculture', 'Agricultural Economics'), ('Agriculture', 'Agricultural Extension and Rural Development'),
  ('Agriculture', 'Fisheries and Aquaculture'),
  ('Computing', 'Software Engineering'), ('Computing', 'Cyber Security'), ('Computing', 'Artificial Intelligence'),
  ('Computing', 'Information Technology'), ('Computing', 'Information Systems'),
  ('Science', 'Statistics'), ('Science', 'Industrial Chemistry'), ('Science', 'Botany'), ('Science', 'Zoology'), ('Science', 'Geophysics'),
  ('Technology Education', 'Construction Technology Education'), ('Technology Education', 'Electrical and Electronics Technology Education'),
  ('Technology Education', 'Mechanical Technology Education'), ('Technology Education', 'Educational Psychology and Counselling'),
  ('Technology Education', 'Business Education'), ('Technology Education', 'Agricultural Education'),
  ('Medical Sciences', 'Medical Laboratory Science'), ('Medical Sciences', 'Human Anatomy'),
  ('Dentistry', 'Dentistry and Dental Surgery'),
  ('Veterinary Medicine', 'Veterinary Medicine')
) as d(faculty, name)
where s.slug = 'abubakar-tafawa-balewa-university-bauchi'
on conflict do nothing;

-- The old joined name is now two departments. Hidden only while nobody uses it.
update public.departments d set status = 'rejected'
 where d.name = 'Agricultural Economics and Extension' and d.status = 'active'
   and d.school_id = (select id from public.schools where slug = 'abubakar-tafawa-balewa-university-bauchi')
   and not exists (select 1 from public.profiles p where p.department_id = d.id)
   and not exists (select 1 from public.class_roles c where c.department_id = d.id)
   and not exists (select 1 from public.library_items l where l.department_id = d.id)
   and not exists (select 1 from public.rep_applications r where r.department_id = d.id);

-- The common list, for every other school: newer computing degrees and two common ones it lacked.
insert into public.departments (school_id, name)
select null, n from unnest(array[
  'Artificial Intelligence', 'Data Science', 'Information Systems', 'Education and Computer Science', 'Environmental Health'
]) as n
on conflict do nothing;
