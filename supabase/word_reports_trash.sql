-- =========================================================
-- سلة المحذوفات لبلاغات الكلمات — «وش الكلمة؟»
-- الصقه في Supabase ← SQL Editor ← Run (مرة وحدة بس)
-- ما يحذف أي بلاغ موجود، يضيف عمود جديد بس.
-- =========================================================

-- ١) عمود جديد: وقت ما انحذف البلاغ للسلة (فاضي = البلاغ مو في السلة)
alter table public.word_reports add column if not exists deleted_at timestamptz;

-- ٢) قاعدة الإضافة: نفس اللي قبل، وزدنا إن اللاعب ما يقدر يضيف بلاغ «محذوف» من برا
drop policy if exists reports_insert_public on public.word_reports;
create policy reports_insert_public on public.word_reports
  for insert to anon, authenticated
  with check (
    reason in ('spelling', 'unclear', 'duplicate', 'inappropriate', 'other')
    and resolved = false
    and deleted_at is null
    and char_length(word) between 1 and 80
    and char_length(word_id) between 1 and 80
    and (details   is null or char_length(details)   <= 200)
    and (reporter  is null or char_length(reporter)  <= 40)
    and (room_code is null or char_length(room_code) <= 8)
    and (device_id is null or char_length(device_id) <= 40)
    and (category  is null or char_length(category)  <= 40)
    and (level     is null or char_length(level)     <= 20)
  );
