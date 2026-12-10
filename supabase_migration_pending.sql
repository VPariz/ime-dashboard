-- =============================================================================
-- MIGRAÇÃO PENDENTE SUPABASE — IME DASHBOARD
-- Execute no SQL Editor do Supabase (Database -> SQL Editor -> New query)
-- Totalmente idempotente (pode ser executado com segurança mais de uma vez).
-- =============================================================================

-- 1. Métricas estatísticas agregadas em turma_disciplina_stats
alter table public.turma_disciplina_stats
  add column if not exists taxa_aprovacao_direta numeric(5,2);

alter table public.turma_disciplina_stats
  add column if not exists correlacoes jsonb not null default '[]'::jsonb;

-- 2. Persistência de ERP/ERO nas notas pessoais (Meu Painel)
alter table public.student_current_grades
  add column if not exists erp numeric(4,2) check (erp is null or (erp >= 0 and erp <= 10));

alter table public.student_current_grades
  add column if not exists ero numeric(4,2) check (ero is null or (ero >= 0 and ero <= 10));

-- 3. Hardening RLS: rascunhos pessoais em student_current_grades restritos ao próprio aluno
drop policy if exists "student_current_grades_rw" on public.student_current_grades;
create policy "student_current_grades_rw"
on public.student_current_grades for all to authenticated
using (
  public.get_my_role() = 'super_admin'
  or (
    turma_id = public.get_my_turma_id()
    and public.get_my_aluno_numero() is not null
    and aluno_numero = public.get_my_aluno_numero()
  )
)
with check (
  public.get_my_role() = 'super_admin'
  or (
    turma_id = public.get_my_turma_id()
    and public.get_my_aluno_numero() is not null
    and aluno_numero = public.get_my_aluno_numero()
  )
);

-- 4. Permitir que alunos da própria turma editem vagas provisórias de Estágio (stage_key = 'estagio')
drop policy if exists "career_vagas_write" on public.career_vagas;
create policy "career_vagas_write"
on public.career_vagas for all to authenticated
using (
  public.get_my_role() = 'super_admin'
  or (public.get_my_role() = 'gestor' and turma_id = public.get_my_turma_id())
  or (stage_key = 'estagio' and turma_id = public.get_my_turma_id())
)
with check (
  public.get_my_role() = 'super_admin'
  or (public.get_my_role() = 'gestor' and turma_id = public.get_my_turma_id())
  or (stage_key = 'estagio' and turma_id = public.get_my_turma_id())
);
