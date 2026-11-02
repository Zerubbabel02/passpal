-- PassPal 026: Stage 1 added tutors.teach_mode without letting students save it, so Become a tutor was refused.
grant insert (teach_mode), update (teach_mode) on public.tutors to authenticated;
