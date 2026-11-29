-- Longbox: a book can be added without a grade and graded later.
-- A book has both a grade and where it came from, or neither.

alter table public.books
  alter column grade drop not null,
  alter column grade_source drop not null,
  add constraint books_grade_is_whole check ((grade is null) = (grade_source is null));
