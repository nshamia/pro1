alter table public.employees
add column if not exists base_salary numeric(12, 2);
