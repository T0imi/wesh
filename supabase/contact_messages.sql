-- =========================================================
-- جدول رسائل «تواصل معنا» و«مراجعاتي» — «وِش الكلمة؟»
-- الصقه في Supabase ← SQL Editor ← Run (مرة وحدة بس)
-- يستخدم نفس دالة الأدمن is_reports_admin() اللي سويناها مع جدول البلاغات،
-- فما يحتاج تكتب إيميلك هنا.
-- =========================================================

-- ١) الجدول: كل رسالة سطر
create table if not exists public.contact_messages (
  id          bigint generated always as identity primary key,
  token       text not null unique,          -- رقم سري للرسالة: يتحفظ في جوال المرسل بس، وفيه يشوف «مراجعاتي»
  topic       text not null,                 -- نوع الرسالة
  message     text not null,                 -- نص الرسالة
  name        text,                          -- اسم المرسل (اختياري)
  contact     text,                          -- إيميله (اختياري)
  device_id   text,                          -- رقم جهاز عشوائي
  status      text not null default 'new',   -- new جديدة | review قيد المراجعة | replied تم الرد | closed مغلقة
  reply       text,                          -- رد الأدمن (يشوفه المرسل)
  replied_at  timestamptz,
  created_at  timestamptz not null default now()
);

-- ٢) الحماية على مستوى الأسطر
alter table public.contact_messages enable row level security;

-- ٣) الزوار يضيفون بس (ما يقرون الجدول أبداً)، والأدمن يقرا ويعدّل ويحذف
revoke all on public.contact_messages from anon, authenticated;
grant insert on public.contact_messages to anon, authenticated;
grant select, update, delete on public.contact_messages to authenticated;

-- ٤) قاعدة الإضافة: أي زائر يرسل رسالة، بس بشروط
drop policy if exists contact_insert_public on public.contact_messages;
create policy contact_insert_public on public.contact_messages
  for insert to anon, authenticated
  with check (
    topic in ('question', 'problem', 'suggestion', 'words', 'other')
    and status = 'new'
    and reply is null
    and replied_at is null
    and char_length(token) between 24 and 64
    and char_length(message) between 5 and 1000
    and (name      is null or char_length(name)      <= 40)
    and (contact   is null or char_length(contact)   <= 120)
    and (device_id is null or char_length(device_id) <= 40)
  );

-- ٥) القراءة والتعديل والحذف: الأدمن بس
drop policy if exists contact_admin_select on public.contact_messages;
create policy contact_admin_select on public.contact_messages
  for select to authenticated
  using (public.is_reports_admin());

drop policy if exists contact_admin_update on public.contact_messages;
create policy contact_admin_update on public.contact_messages
  for update to authenticated
  using (public.is_reports_admin())
  with check (public.is_reports_admin() and status in ('new', 'review', 'replied', 'closed'));

drop policy if exists contact_admin_delete on public.contact_messages;
create policy contact_admin_delete on public.contact_messages
  for delete to authenticated
  using (public.is_reports_admin());

-- ٦) «مراجعاتي»: المرسل يشوف رسائله هو بس، بالأرقام السرية اللي في جواله.
--    الدالة ترجّع الأعمدة اللي يحتاجها بس (بدون رقم الجهاز ولا إيميل الأدمن)،
--    وما ترجّع شي لأي رقم ما يعرفه.
create or replace function public.my_contact_messages(tokens text[])
returns table (
  token text, topic text, message text, status text,
  reply text, replied_at timestamptz, created_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select m.token, m.topic, m.message, m.status, m.reply, m.replied_at, m.created_at
  from public.contact_messages m
  where m.token = any (tokens[1:30])   -- ٣٠ رسالة بالكثير في الطلب الواحد
  order by m.created_at desc
$$;

revoke all on function public.my_contact_messages(text[]) from public;
grant execute on function public.my_contact_messages(text[]) to anon, authenticated;
