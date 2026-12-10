import { DEFAULT_CURSOS_IME } from '../config/constants.js';
import { escapeHtml, getNextSemesterCode, refreshIcons } from '../utils/format.js';
import {
  buildDefaultCredentials,
  createEmptyTurmaDataset,
  generateRandomStrongPassword,
  normalizeUsernameToEmail,
} from '../services/auth.js';
import { loadTurmaAvatarsFromSupabase } from '../services/avatars.js';
import { ensureSemesterInMetadata } from '../domain/academicCalc.js';
import { syncCareerStageTab } from './career.js';

export function setGestaoStatus(msg, type = 'info') {
  const el = document.getElementById('gestaoStatusBanner');
  if (!el) return;
  if (!msg) {
    el.classList.add('hidden');
    return;
  }
  const styles = {
    ok: 'p-3 rounded-xl text-xs font-semibold bg-emerald-500/15 border border-emerald-500/35 text-emerald-300',
    warn: 'p-3 rounded-xl text-xs font-semibold bg-amber-500/15 border border-amber-500/35 text-amber-300',
    err: 'p-3 rounded-xl text-xs font-semibold bg-rose-500/15 border border-rose-500/35 text-rose-300',
    info: 'p-3 rounded-xl text-xs font-semibold bg-sky-500/15 border border-sky-500/35 text-sky-300',
  };
  el.className = styles[type] || styles.info;
  el.textContent = msg;
  el.classList.remove('hidden');
}

export async function initSuperAdminPanel(ctx, { markGestaoDirty }) {
  const { DATA, sessionMeta, isSuperAdmin, visibleTurmas, activeTurma, gestaoState } = ctx;
  const panel = document.getElementById('superAdminPanel');
  if (!panel) return;

  if (!isSuperAdmin && sessionMeta.mode !== 'demo') {
    panel.classList.add('hidden');
    return;
  }
  panel.classList.remove('hidden');
  document.getElementById('saDemoNotice')?.classList.toggle('hidden', sessionMeta.mode !== 'demo');

  const semInp = document.getElementById('saSemestreAtualInput');
  if (semInp) semInp.value = ctx.currentSem;

  const wlTurmaSel = document.getElementById('saWlTurma');
  if (wlTurmaSel) {
    wlTurmaSel.innerHTML =
      visibleTurmas.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.nome)}</option>`).join('') +
      '<option value="">Todas (Admin Geral)</option>';
    wlTurmaSel.value = activeTurma.id;
  }

  const loadUsersList = async () => {
    const box = document.getElementById('saUsersList');
    if (!box) return;
    if (sessionMeta.mode !== 'supabase' || !sessionMeta.sb) {
      box.innerHTML =
        '<div class="p-3 text-slate-400">Modo Demo: conecte ao servidor para listar contas, definir permissões, vincular matrículas e redefinir senhas. Você pode testar <strong>Prévia Logins (.csv)</strong> acima.</div>';
      return;
    }
    box.innerHTML = '<div class="p-3 text-slate-400">Carregando usuários e whitelist...</div>';
    try {
      const [{ data: roles }, { data: wl }] = await Promise.all([
        sessionMeta.sb
          .from('user_roles')
          .select('*')
          .order('turma_id', { ascending: true })
          .order('username', { ascending: true }),
        sessionMeta.sb.from('allowed_emails').select('*').order('email'),
      ]);
      const turmaOptions = (selected) =>
        `<option value="" ${!selected ? 'selected' : ''}>Todas</option>` +
        visibleTurmas
          .map(
            (t) =>
              `<option value="${escapeHtml(t.id)}" ${t.id === selected ? 'selected' : ''}>${escapeHtml(t.nome)}</option>`
          )
          .join('');

      const activeRows = (roles || [])
        .map((u) => {
          const tempMs = u.temp_admin_until ? new Date(u.temp_admin_until).getTime() : 0;
          const tempActive = tempMs > Date.now();
          const tempRemMin = tempActive ? Math.max(1, Math.ceil((tempMs - Date.now()) / 60000)) : 0;
          const uidSafe = escapeHtml(u.user_id);
          return `
          <div class="p-2.5 space-y-1.5" data-sa-user-row="${uidSafe}">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="font-bold text-slate-100 truncate">${escapeHtml(u.username || u.email)}${
            u.must_change_password
              ? ' <span class="text-[9.5px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">1º Acesso</span>'
              : ''
          }${
            tempActive
              ? ` <span class="text-[9.5px] px-1.5 py-0.5 rounded bg-purple-500/25 text-purple-200 border border-purple-500/40">Admin Temp (${tempRemMin}m)</span>`
              : ''
          }</div>
                <div class="text-[10px] text-slate-400 truncate">${escapeHtml(u.email)}</div>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                ${
                  u.role !== 'super_admin'
                    ? `<button type="button" data-temp-admin="${uidSafe}" data-temp-active="${
                        tempActive ? '1' : '0'
                      }" class="text-[10px] ${
                        tempActive
                          ? 'text-purple-200 bg-purple-500/25 border-purple-500/40'
                          : 'text-cyan-300 bg-cyan-500/15 border-cyan-500/30'
                      } hover:opacity-90 px-2 py-1 rounded border font-semibold" title="Conceder ou revogar visão temporária de admin (somente leitura)">${
                        tempActive ? 'Revogar Temp' : 'Admin Temp'
                      }</button>`
                    : ''
                }
                <button type="button" data-reset-pw="${uidSafe}" class="text-[10px] text-amber-300 hover:text-amber-200 px-2 py-1 rounded bg-amber-500/15 border border-amber-500/30 font-semibold" title="Redefinir senha temporária e exigir troca no próximo acesso">Resetar Senha</button>
                <button type="button" data-del-role="${uidSafe}" class="text-[10px] text-rose-400 hover:text-rose-300 px-2 py-1 rounded bg-rose-500/10">Remover</button>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <select data-edit-role="${uidSafe}" class="text-[11px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-slate-200 font-semibold">
                <option value="viewer" ${u.role === 'viewer' ? 'selected' : ''}>Aluno</option>
                <option value="gestor" ${u.role === 'gestor' ? 'selected' : ''}>Admin da Turma</option>
                <option value="super_admin" ${u.role === 'super_admin' ? 'selected' : ''}>Admin Geral</option>
              </select>
              <select data-edit-turma="${uidSafe}" class="text-[11px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-slate-200 font-semibold">
                ${turmaOptions(u.turma_id)}
              </select>
              <input type="number" data-edit-num="${uidSafe}" value="${
            u.aluno_numero ?? ''
          }" placeholder="Nº Matr." class="w-20 text-[11px] font-mono-numbers bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-slate-200">
              <button type="button" data-save-role="${uidSafe}" class="text-[10.5px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">Salvar</button>
            </div>
          </div>`;
        })
        .join('');

      const wlRows = (wl || [])
        .map(
          (w) => `
          <div class="p-2 flex items-center justify-between gap-2 bg-slate-900/40">
            <div class="min-w-0">
              <div class="font-semibold text-slate-200 truncate">${escapeHtml(w.username || w.email)}</div>
              <div class="text-[10px] text-amber-300">Whitelist · ${escapeHtml(w.role)} · ${escapeHtml(
            w.turma_id || 'Todas'
          )}${w.aluno_numero ? ` · Nº ${Number(w.aluno_numero)}` : ''}</div>
            </div>
            <button type="button" data-del-wl="${escapeHtml(
              w.email
            )}" class="text-[10px] text-rose-400 hover:text-rose-300 px-2 py-0.5 rounded bg-rose-500/10">Remover</button>
          </div>
        `
        )
        .join('');

      box.innerHTML =
        activeRows + wlRows ||
        '<div class="p-3 text-slate-500">Nenhum usuário listado em user_roles ou allowed_emails.</div>';

      box.querySelectorAll('button[data-save-role]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const uid = btn.getAttribute('data-save-role');
          const escUid = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(uid) : uid;
          const nextRole = box.querySelector(`select[data-edit-role="${escUid}"]`)?.value || 'viewer';
          const rawTurma = box.querySelector(`select[data-edit-turma="${escUid}"]`)?.value || '';
          const rawNum = box.querySelector(`input[data-edit-num="${escUid}"]`)?.value || '';
          const turma_id = nextRole === 'super_admin' ? null : rawTurma || null;
          const aluno_numero = rawNum ? parseInt(rawNum, 10) : null;
          const { error } = await sessionMeta.sb
            .from('user_roles')
            .update({ role: nextRole, turma_id, aluno_numero })
            .eq('user_id', uid);
          if (error) {
            setGestaoStatus(`Erro ao atualizar usuário: ${error.message}`, 'err');
          } else {
            setGestaoStatus(`Permissões atualizadas (${nextRole}${turma_id ? ` · ${turma_id}` : ''}).`, 'ok');
            loadUsersList();
          }
        });
      });

      box.querySelectorAll('button[data-temp-admin]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const uid = btn.getAttribute('data-temp-admin');
          const isActive = btn.getAttribute('data-temp-active') === '1';
          let mins = 0;
          if (!isActive) {
            const raw = window.prompt(
              'Por quantos minutos liberar visão temporária de admin (somente leitura, 1 a 120)?',
              '10'
            );
            if (raw === null) return;
            mins = parseInt(raw, 10);
            if (!Number.isFinite(mins) || mins <= 0) return;
          }
          const { error } = await sessionMeta.sb.rpc('grant_temp_admin_access', {
            p_target_user_id: uid,
            p_minutes: mins,
          });
          if (error) {
            setGestaoStatus(`Erro ao configurar acesso temporário: ${error.message}`, 'err');
          } else {
            setGestaoStatus(
              mins > 0
                ? `Visão temporária de admin liberada por ${mins} min (expira automaticamente).`
                : 'Acesso temporário revogado.',
              'ok'
            );
            loadUsersList();
          }
        });
      });

      box.querySelectorAll('button[data-reset-pw]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const uid = btn.getAttribute('data-reset-pw');
          const customPw = window.prompt(
            'Digite uma senha temporária forte ou deixe EM BRANCO para gerar senha aleatória segura:',
            ''
          );
          if (customPw === null) return;
          try {
            const { data, error } = await sessionMeta.sb.functions.invoke('admin-users', {
              body: { action: 'reset_password', user_id: uid, new_password: customPw.trim(), force_change: true },
            });
            if (error || data?.error) throw new Error(data?.error || error?.message);
            setGestaoStatus(
              `Senha de ${data.username} redefinida para "${data.temp_password}" (troca obrigatória no próximo login).`,
              'ok'
            );
            loadUsersList();
          } catch (err) {
            setGestaoStatus(
              `Erro ao resetar senha via Edge Function: ${err.message}. Alternativa: rode "python manage_supabase_users.py reset --login ..." no terminal.`,
              'warn'
            );
          }
        });
      });

      box.querySelectorAll('button[data-del-role]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const uid = btn.getAttribute('data-del-role');
          await sessionMeta.sb.from('user_roles').delete().eq('user_id', uid);
          loadUsersList();
        });
      });

      box.querySelectorAll('button[data-del-wl]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await sessionMeta.sb.from('allowed_emails').delete().eq('email', btn.getAttribute('data-del-wl'));
          loadUsersList();
        });
      });
    } catch (err) {
      box.innerHTML = `<div class="p-3 text-rose-300">Erro: ${escapeHtml(err.message)}</div>`;
    }
  };

  loadUsersList();
  document.getElementById('btnSaRefreshUsers')?.addEventListener('click', loadUsersList);

  const loadAuditLogsList = async () => {
    const box = document.getElementById('saAuditLogsList');
    if (!box) return;
    if (sessionMeta.mode !== 'supabase' || !sessionMeta.sb) {
      box.innerHTML =
        '<div class="p-3 text-slate-400">Modo Demo: conecte ao servidor para visualizar o histórico de auditoria (<code>audit_logs</code>).</div>';
      return;
    }
    box.innerHTML = '<div class="p-3 text-slate-400">Carregando logs de auditoria...</div>';
    try {
      const { data: logs, error } = await sessionMeta.sb
        .from('audit_logs')
        .select('id, action, target, details, created_at')
        .order('created_at', { ascending: false })
        .limit(25);
      if (error) throw new Error(error.message);
      if (!Array.isArray(logs) || logs.length === 0) {
        box.innerHTML = '<div class="p-3 text-slate-500">Nenhum evento registrado ainda.</div>';
        return;
      }
      const actionLabels = {
        claim_google_account: { text: 'Vínculo Google', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
        grant_temp_admin: { text: 'Admin Temp (+)', cls: 'bg-purple-500/20 text-purple-200 border-purple-500/35' },
        revoke_temp_admin: { text: 'Revogou Temp', cls: 'bg-slate-800 text-slate-300 border-slate-700' },
        provision_turma_users: { text: 'Provisionamento', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
        reset_password: { text: 'Reset de Senha', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
        delete_user: { text: 'Remoção de Conta', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
      };
      box.innerHTML = logs
        .map((lg) => {
          const dt = lg.created_at
            ? new Date(lg.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
            : '-';
          const badge = actionLabels[lg.action] || {
            text: lg.action || 'Evento',
            cls: 'bg-slate-800 text-slate-300 border-slate-700',
          };
          const detStr =
            lg.details && typeof lg.details === 'object'
              ? Object.entries(lg.details)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(' · ')
              : '';
          return `
            <div class="p-2.5 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span class="px-2 py-0.5 rounded border text-[10px] font-bold shrink-0 ${badge.cls}">${escapeHtml(
            badge.text
          )}</span>
                <span class="font-bold text-slate-200 truncate">${escapeHtml(lg.target || '-')}</span>
                ${detStr ? `<span class="text-[10.5px] text-slate-400 truncate">${escapeHtml(detStr)}</span>` : ''}
              </div>
              <span class="text-[10px] text-slate-500 font-mono-numbers shrink-0">${escapeHtml(dt)}</span>
            </div>
          `;
        })
        .join('');
    } catch (err) {
      box.innerHTML = `<div class="p-3 text-amber-300">Tabela <code>audit_logs</code> indisponível ou sem permissão (${escapeHtml(
        err.message
      )}).</div>`;
    }
  };
  loadAuditLogsList();
  document.getElementById('btnSaRefreshAuditLogs')?.addEventListener('click', loadAuditLogsList);

  document.getElementById('btnSaExportCredentialsPreview')?.addEventListener('click', () => {
    if (!DATA.alunos.length) {
      setGestaoStatus('Nenhum aluno nesta turma para gerar prévia de logins.', 'warn');
      return;
    }
    const seen = new Set();
    const lines = ['Matricula,Nome,Login,SenhaTemporariaForte,EmailInterno'];
    DATA.alunos.forEach((a) => {
      let creds = buildDefaultCredentials(a.nome, activeTurma.id, { randomPassword: true });
      if (seen.has(creds.internalEmail)) {
        const base = creds.loginDisplay.replace(/\s+(\d+)$/, ` ${a.numero} $1`);
        const under = base.replace(/\s+/g, '_');
        creds = {
          loginDisplay: base,
          internalEmail: `${under.toLowerCase()}@ime.local`,
          defaultPassword: generateRandomStrongPassword(12),
        };
      }
      seen.add(creds.internalEmail);
      lines.push(
        `${a.numero},"${String(a.nome).replace(/"/g, '""')}","${creds.loginDisplay}","${creds.defaultPassword}","${creds.internalEmail}"`
      );
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `logins_temporarios_${activeTurma.id}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setGestaoStatus(
      `CSV gerado com ${DATA.alunos.length} logins e senhas fortes temporárias (${activeTurma.nome}). Armazene em local seguro.`,
      'ok'
    );
  });

  document.getElementById('btnSaUnlockTurmaProfiles')?.addEventListener('click', async () => {
    if (!isSuperAdmin) return;
    if (
      !confirm(
        `Liberar a visibilidade (nomes, fichas e fotos) de TODOS os alunos de ${activeTurma.nome}?\n\nCada aluno ainda poderá desativar a exibição individualmente no Meu Painel caso deseje.`
      )
    ) {
      return;
    }
    if (sessionMeta.mode !== 'supabase' || !sessionMeta.sb) {
      DATA.alunos.forEach((a) => {
        a._perfilPublico = true;
      });
      ctx.actions.applyFilters?.();
      setGestaoStatus(`Modo Demo: todos os perfis de ${activeTurma.nome} marcados como visíveis.`, 'ok');
      return;
    }
    const btn = document.getElementById('btnSaUnlockTurmaProfiles');
    if (btn) btn.disabled = true;
    setGestaoStatus(`Liberando perfis públicos de ${activeTurma.nome}...`, 'info');
    try {
      const nowIso = new Date().toISOString();
      const { error } = await sessionMeta.sb
        .from('student_profiles')
        .update({ perfil_publico: true, consentimento_em: nowIso, updated_at: nowIso })
        .eq('turma_id', activeTurma.id);
      if (error) throw new Error(error.message);

      const { data: profRows } = await sessionMeta.sb
        .from('student_profiles')
        .select('aluno_numero, nome_exibicao, perfil_publico')
        .eq('turma_id', activeTurma.id);
      const profMap = new Map((profRows || []).map((r) => [Number(r.aluno_numero), r]));
      DATA.alunos.forEach((a) => {
        const p = profMap.get(Number(a.numero));
        a._perfilPublico = p ? Boolean(p.perfil_publico) : true;
        if (p?.nome_exibicao) a.nome = p.nome_exibicao;
      });
      await loadTurmaAvatarsFromSupabase(ctx);
      ctx.actions.applyFilters?.();
      setGestaoStatus(`Perfis de ${activeTurma.nome} liberados com sucesso.`, 'ok');
    } catch (err) {
      setGestaoStatus(`Erro ao liberar perfis: ${err.message}`, 'err');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.getElementById('btnSaProvisionTurma')?.addEventListener('click', async () => {
    if (!DATA.alunos.length) {
      setGestaoStatus('Esta turma ainda não possui alunos cadastrados.', 'warn');
      return;
    }
    if (sessionMeta.mode !== 'supabase' || !sessionMeta.sb || !isSuperAdmin) {
      const sample = buildDefaultCredentials(DATA.alunos[0].nome, activeTurma.id, { randomPassword: true });
      setGestaoStatus(
        `Simulação Demo: seriam gerados ${DATA.alunos.length} logins com senhas fortes aleatórias (ex.: "${sample.loginDisplay}" / "${sample.defaultPassword}") e troca obrigatória no 1º acesso.`,
        'info'
      );
      return;
    }
    setGestaoStatus(`Criando contas para ${DATA.alunos.length} alunos em ${activeTurma.nome}...`, 'info');
    try {
      const { data, error } = await sessionMeta.sb.functions.invoke('admin-users', {
        body: {
          action: 'provision_turma_users',
          turma_id: activeTurma.id,
          alunos: DATA.alunos.map((a) => ({ numero: a.numero, nome: a.nome })),
        },
      });
      if (error || data?.error) throw new Error(data?.error || error?.message);
      setGestaoStatus(
        `Provisionamento concluído: ${data.created_count} conta(s) criada(s), ${data.skipped_count} já existente(s).`,
        'ok'
      );
      loadUsersList();
    } catch (err) {
      setGestaoStatus(
        `Edge Function admin-users indisponível (${err.message}). Alternativa CLI: python manage_supabase_users.py provision --turma ${activeTurma.id} --file data.json`,
        'warn'
      );
    }
  });

  document.getElementById('btnSaSaveSemestre')?.addEventListener('click', async () => {
    const nextSem = (document.getElementById('saSemestreAtualInput')?.value || '').trim();
    if (!nextSem) return;
    ctx.currentSem = nextSem;
    gestaoState.selectedSemestre = nextSem;
    ensureSemesterInMetadata(DATA, nextSem);
    if (sessionMeta.mode === 'supabase' && sessionMeta.sb && isSuperAdmin) {
      const { error } = await sessionMeta.sb.from('turmas').update({ semestre_atual: nextSem }).eq('id', activeTurma.id);
      if (error) {
        setGestaoStatus(`Erro ao atualizar semestre no banco: ${error.message}`, 'err');
        return;
      }
    }
    activeTurma.semestre_atual = nextSem;
    const lockPill = document.getElementById('gestaoSemestreLockPill');
    if (lockPill) lockPill.textContent = `Semestre Editável: ${nextSem}`;
    const impLbl = document.getElementById('impSemAtualLabel');
    if (impLbl) impLbl.textContent = nextSem;
    markGestaoDirty(true);
    syncCareerStageTab(ctx, { reloadStore: true });
    ctx.actions.recalculateFullDataset?.();
    setGestaoStatus(`Semestre editável da turma atualizado para ${nextSem}.`, 'ok');
  });

  document.getElementById('btnSaAdvanceSemestre')?.addEventListener('click', () => {
    const nextSem = getNextSemesterCode(ctx.currentSem);
    const inp = document.getElementById('saSemestreAtualInput');
    if (inp) inp.value = nextSem;
    document.getElementById('btnSaSaveSemestre')?.click();
  });

  document.getElementById('btnSaCreateTurma')?.addEventListener('click', async () => {
    const id = (document.getElementById('saNewTurmaId')?.value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');
    const nome = (document.getElementById('saNewTurmaNome')?.value || '').trim();
    const sem = (document.getElementById('saNewTurmaSem')?.value || '1.1').trim();
    if (!id || !nome) {
      setGestaoStatus('Informe ID (ex: turma_29) e Nome da nova turma.', 'warn');
      return;
    }
    if (sessionMeta.mode !== 'supabase' || !sessionMeta.sb || !isSuperAdmin) {
      setGestaoStatus(
        `Simulação Demo: nova turma "${nome}" (${id}, sem. ${sem}) seria criada no Supabase Storage (${id}/data.json).`,
        'info'
      );
      return;
    }
    const storagePath = `${id}/data.json`;
    const starterData = createEmptyTurmaDataset(
      { id, nome, semestre_atual: sem },
      DATA.metadata?.cursos || DEFAULT_CURSOS_IME
    );
    const { error: tErr } = await sessionMeta.sb.from('turmas').insert({
      id,
      nome,
      semestre_atual: sem,
      storage_path: storagePath,
    });
    if (tErr) {
      setGestaoStatus(`Erro ao criar turma: ${tErr.message}`, 'err');
      return;
    }
    const blob = new Blob([JSON.stringify(starterData)], { type: 'application/json' });
    const { error: uErr } = await sessionMeta.sb.storage.from(sessionMeta.bucket).upload(storagePath, blob, {
      upsert: true,
      contentType: 'application/json',
    });
    if (uErr) {
      setGestaoStatus(`Turma criada, mas erro ao inicializar ${storagePath}: ${uErr.message}`, 'warn');
      return;
    }
    try {
      sessionStorage.setItem('ime_super_turma', id);
    } catch {}
    setGestaoStatus(`Turma "${nome}" criada. Recarregando para abrir a nova turma...`, 'ok');
    setTimeout(() => window.location.reload(), 900);
  });

  const addWhitelistEntries = async (entries) => {
    const role = document.getElementById('saWlRole')?.value || 'viewer';
    const turma_id = role === 'super_admin' ? null : document.getElementById('saWlTurma')?.value || null;
    if (sessionMeta.mode !== 'supabase' || !sessionMeta.sb || !isSuperAdmin) {
      setGestaoStatus(
        `Simulação Demo: ${entries.length} entrada(s) autorizada(s) como "${role}" (${turma_id || 'Todas'}).`,
        'info'
      );
      return;
    }
    const rows = entries
      .map((item) => {
        const raw = String(item.raw || '').trim();
        return {
          email: normalizeUsernameToEmail(raw),
          username: raw.includes('@') ? null : raw,
          role,
          turma_id,
          aluno_numero: item.aluno_numero || null,
        };
      })
      .filter((r) => r.email);
    const { error } = await sessionMeta.sb.from('allowed_emails').upsert(rows, { onConflict: 'email' });
    if (error) {
      setGestaoStatus(`Erro ao salvar whitelist: ${error.message}`, 'err');
      return;
    }
    setGestaoStatus(`${rows.length} acesso(s) pré-autorizado(s) com sucesso.`, 'ok');
    loadUsersList();
  };

  document.getElementById('btnSaAddWhitelist')?.addEventListener('click', () => {
    const raw = (document.getElementById('saWlEmail')?.value || '').trim();
    const numRaw = (document.getElementById('saWlAlunoNum')?.value || '').trim();
    if (!raw) return;
    addWhitelistEntries([{ raw, aluno_numero: numRaw ? parseInt(numRaw, 10) : null }]);
    const elEmail = document.getElementById('saWlEmail');
    if (elEmail) elEmail.value = '';
    const elNum = document.getElementById('saWlAlunoNum');
    if (elNum) elNum.value = '';
  });

  document.getElementById('btnSaBatchWhitelist')?.addEventListener('click', () => {
    document.getElementById('saBatchBox')?.classList.toggle('hidden');
  });

  document.getElementById('btnSaSubmitBatch')?.addEventListener('click', () => {
    const raw = document.getElementById('saBatchEmailsText')?.value || '';
    const entries = raw
      .split(/\r?\n/)
      .map((line) => {
        const parts = line
          .split(/[,;]/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (!parts.length) return null;
        return { raw: parts[0], aluno_numero: parts[1] ? parseInt(parts[1], 10) : null };
      })
      .filter(Boolean);
    if (!entries.length) return;
    addWhitelistEntries(entries);
    const ta = document.getElementById('saBatchEmailsText');
    if (ta) ta.value = '';
    document.getElementById('saBatchBox')?.classList.add('hidden');
  });

  refreshIcons();
}
