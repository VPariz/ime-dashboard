import { getTurmaCareerStage } from '../state/store.js';
import { syncMobileBottomNavVisibility } from '../ui/navigation.js';
import {
  escapeHtml,
  fmtNum,
  getMaxCareerPrefsCount,
  getVinculoBadge,
  refreshIcons,
} from '../utils/format.js';

export function getActiveCareerScope(ctx) {
  if (!ctx.activeCareerStage?.enabled) return 'TURMA_COMPLETA';
  return ctx.activeCareerStage.scopeMode === 'turma' ? 'TURMA_COMPLETA' : ctx.state.estagioCurso;
}

export function getEstagioCursoStore(ctx, scopeKey) {
  if (!ctx.state.estagioData[scopeKey]) {
    const placeholders = ctx.activeCareerStage?.enabled ? ctx.activeCareerStage.buildDefaultVagas(scopeKey) : [];
    ctx.state.estagioData[scopeKey] = { vagas: placeholders, prefs: {} };
  }
  return ctx.state.estagioData[scopeKey];
}

export function getEstagioScore(ctx, aluno) {
  if (ctx.state.estagioCriterio === 'geral') return aluno.mediaGeral;
  if (ctx.state.estagioCriterio === 'cumulativo') {
    const evCur =
      (aluno.evolucao || []).find((e) => e.semestre === ctx.currentSem) ||
      (aluno.evolucao || [])[(aluno.evolucao || []).length - 1];
    return evCur?.mediaGradCumulativo ?? aluno.mediaGraduacao;
  }
  return aluno.mediaGraduacao;
}

export function getEstagioCriterioLabel(ctx) {
  if (ctx.state.estagioCriterio === 'geral') return 'CR Geral (80/20)';
  if (ctx.state.estagioCriterio === 'cumulativo') return `Graduação com prévia do ${ctx.currentSem}`;
  return 'CR Graduação oficial (semestres fechados)';
}

export function getEstagioRankedAlunos(ctx, scopeKey) {
  if (!ctx.activeCareerStage?.enabled) return [];
  const allowedVinculos = ctx.activeCareerStage.vinculosAllowed || ['Ativa'];
  return ctx.DATA.alunos
    .filter((a) => {
      if (!allowedVinculos.includes(a.vinculo)) return false;
      if (ctx.activeCareerStage.scopeMode === 'turma') return true;
      return a.curso === scopeKey;
    })
    .sort((a, b) => (getEstagioScore(ctx, b) ?? 0) - (getEstagioScore(ctx, a) ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function canManageAllPrefs(ctx) {
  if (ctx.sessionMeta.mode === 'demo') return ctx.demoCareerViewAs !== 'viewer';
  return ctx.isEffectiveAdminView() || ctx.userRole === 'gestor';
}

export function canManageCareerSlots(ctx) {
  if (ctx.activeCareerStage?.key === 'estagio') return true;
  return canManageAllPrefs(ctx);
}

export function canEditAlunoPrefs(ctx, alunoNumero) {
  if (canManageAllPrefs(ctx)) return true;
  const myNum = ctx.getEffectiveAlunoNumero();
  return myNum !== null && String(myNum) === String(alunoNumero);
}

export function setEstagioStatus(msg, isSaved = false) {
  const el = document.getElementById('estagioStatusMsg');
  if (!el) return;
  el.textContent = msg;
  el.className = isSaved ? 'text-xs text-emerald-400 font-bold' : 'text-xs text-amber-300 font-medium';
}

export function syncCareerStageTab(ctx, { reloadStore = false } = {}) {
  const prevKey = ctx.activeCareerStage?.key;
  ctx.activeCareerStage = getTurmaCareerStage(ctx.DATA, ctx.currentSem);

  const navBtn = document.getElementById('navTabCareerBtn');
  const navLbl = document.getElementById('navTabCareerLabel');
  navBtn?.classList.toggle('hidden', !ctx.activeCareerStage.enabled);
  syncMobileBottomNavVisibility(ctx);

  if (!ctx.activeCareerStage.enabled) {
    if (ctx.state.currentTab === 'estagio') ctx.actions.switchTab?.('overview');
    return;
  }

  if (navLbl) navLbl.textContent = ctx.activeCareerStage.tabLabel;

  if (reloadStore || prevKey !== ctx.activeCareerStage.key) {
    ctx.careerLoadedStageKey = null;
    ctx.state.estagioData = ctx.loadCareerStoreForStage(ctx.activeCareerStage);
    ctx.state.estagioCriterio = ctx.activeCareerStage.defaultCriterio || 'cumulativo';
    ctx.state.estagioExpandedAluno = null;
  }

  const titleEl = document.getElementById('careerHeadingTitle');
  const badgeEl = document.getElementById('careerHeadingBadge');
  const subEl = document.getElementById('careerHeadingSubtitle');
  const cursoWrap = document.getElementById('careerCursoWrapper');
  const addBtn = document.getElementById('careerAddBtnLabel');
  const inpNome = document.getElementById('inputNovaVagaNome');
  const optCum = document.getElementById('optEstagioCumulativo');
  const selCrit = document.getElementById('selectEstagioCriterio');

  if (titleEl) titleEl.textContent = ctx.activeCareerStage.heading;
  if (badgeEl) badgeEl.textContent = ctx.activeCareerStage.badge;
  if (subEl) subEl.textContent = ctx.activeCareerStage.subtitle;
  if (cursoWrap) cursoWrap.classList.toggle('hidden', ctx.activeCareerStage.scopeMode === 'turma');
  if (addBtn) addBtn.textContent = ctx.activeCareerStage.addBtnLabel;
  if (inpNome) inpNome.placeholder = ctx.activeCareerStage.itemPlaceholder;
  if (optCum) optCum.textContent = `Graduação com prévia do ${ctx.currentSem} (inclui notas em andamento)`;
  if (selCrit) selCrit.value = ctx.state.estagioCriterio;

  if (ctx.state.currentTab === 'estagio') {
    renderEstagioTab(ctx);
  }
}

export async function loadCareerFromSupabase(ctx, { silent = false } = {}) {
  if (ctx.sessionMeta.mode !== 'supabase' || !ctx.sessionMeta.sb || !ctx.activeCareerStage?.enabled) return;
  const sb = ctx.sessionMeta.sb;
  const stageKey = ctx.activeCareerStage.key;
  try {
    const [{ data: vagaRows, error: vErr }, { data: prefRows, error: pErr }] = await Promise.all([
      sb
        .from('career_vagas')
        .select('*')
        .eq('turma_id', ctx.activeTurma.id)
        .eq('stage_key', stageKey)
        .order('sort_order', { ascending: true }),
      sb
        .from('career_preferences')
        .select('*')
        .eq('turma_id', ctx.activeTurma.id)
        .eq('stage_key', stageKey),
    ]);
    if (vErr) throw new Error(vErr.message);
    if (pErr) throw new Error(pErr.message);

    const nextData = {};
    const isLegacyPlaceholder = (n) => /^Local \d+( \(Placeholder\))?$/i.test(String(n || '').trim());
    const legacyScopes = new Set();
    const byScope = {};
    (vagaRows || []).forEach((v) => {
      (byScope[v.scope_key] = byScope[v.scope_key] || []).push(v);
    });
    Object.entries(byScope).forEach(([sk, rows]) => {
      if (stageKey === 'estagio' && rows.every((r) => isLegacyPlaceholder(r.nome))) legacyScopes.add(sk);
    });
    (vagaRows || []).filter((v) => !legacyScopes.has(v.scope_key)).forEach((v) => {
      if (!nextData[v.scope_key]) {
        nextData[v.scope_key] = {
          vagas: [],
          prefs: {},
          _fromDb: true,
          isProvisional: v.is_provisional !== false,
        };
      } else if (v.is_provisional === false) {
        nextData[v.scope_key].isProvisional = false;
      }
      nextData[v.scope_key].vagas.push({ id: v.id, nome: v.nome, qtd: Number(v.qtd) || 1 });
    });
    (prefRows || []).forEach((p) => {
      if (!nextData[p.scope_key]) {
        nextData[p.scope_key] = {
          vagas: ctx.activeCareerStage.buildDefaultVagas(p.scope_key),
          prefs: {},
          _fromDb: false,
          isProvisional: true,
        };
      }
      nextData[p.scope_key].prefs[p.aluno_numero] = Array.isArray(p.prefs) ? p.prefs : [];
    });

    ctx.state.estagioData = nextData;
    ctx.careerLoadedStageKey = stageKey;
    if (!silent) {
      const now = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      setEstagioStatus(`Sincronizado ao vivo (${now})`, true);
    }
    renderEstagioTab(ctx);
  } catch (err) {
    if (!silent) setEstagioStatus(`Aviso ao carregar carreira: ${err.message}`);
  }
}

export function subscribeCareerRealtime(ctx) {
  if (ctx.sessionMeta.mode !== 'supabase' || !ctx.sessionMeta.sb || !ctx.activeCareerStage?.enabled) return;
  if (ctx.careerRealtimeChannel) {
    try {
      ctx.sessionMeta.sb.removeChannel(ctx.careerRealtimeChannel);
    } catch {}
    ctx.careerRealtimeChannel = null;
  }
  const chName = `career_live_${ctx.activeTurma.id}_${ctx.activeCareerStage.key}`;
  ctx.careerRealtimeChannel = ctx.sessionMeta.sb
    .channel(chName)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'career_vagas', filter: `turma_id=eq.${ctx.activeTurma.id}` },
      () => {
        if (ctx.state.currentTab === 'estagio') loadCareerFromSupabase(ctx, { silent: false });
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'career_preferences', filter: `turma_id=eq.${ctx.activeTurma.id}` },
      () => {
        if (ctx.state.currentTab === 'estagio') loadCareerFromSupabase(ctx, { silent: false });
      }
    )
    .subscribe();
}

export async function saveEstagioData(ctx) {
  const scopeKey = getActiveCareerScope(ctx);
  const store = getEstagioCursoStore(ctx, scopeKey);
  const canSlots = canManageCareerSlots(ctx);
  const canAllPrefs = canManageAllPrefs(ctx);

  if (ctx.sessionMeta.mode === 'supabase' && ctx.sessionMeta.sb) {
    const sb = ctx.sessionMeta.sb;
    const stageKey = ctx.activeCareerStage.key;
    setEstagioStatus('Salvando...');
    try {
      if (canSlots) {
        const { error: delErr } = await sb
          .from('career_vagas')
          .delete()
          .eq('turma_id', ctx.activeTurma.id)
          .eq('stage_key', stageKey)
          .eq('scope_key', scopeKey);
        if (delErr) throw new Error(delErr.message);

        if (store.vagas.length > 0) {
          const isProv = canAllPrefs ? store.isProvisional !== false : true;
          const vagaRows = store.vagas.map((v, idx) => ({
            id: v.id || `v_${idx + 1}`,
            turma_id: ctx.activeTurma.id,
            stage_key: stageKey,
            scope_key: scopeKey,
            nome: v.nome,
            qtd: Math.max(1, Number(v.qtd) || 1),
            is_provisional: isProv,
            sort_order: idx,
            updated_by: ctx.sessionMeta.userId || null,
            updated_at: new Date().toISOString(),
          }));
          let { error: insErr } = await sb.from('career_vagas').insert(vagaRows);
          if (insErr && /is_provisional/i.test(insErr.message || '')) {
            const fallbackRows = vagaRows.map(({ is_provisional, ...rest }) => rest);
            const retry = await sb.from('career_vagas').insert(fallbackRows);
            insErr = retry.error;
          }
          if (insErr) throw new Error(insErr.message);
        }
        store._fromDb = true;
      }

      if (canAllPrefs) {
        const prefEntries = Object.entries(store.prefs || {}).map(([num, prefs]) => ({
          turma_id: ctx.activeTurma.id,
          stage_key: stageKey,
          scope_key: scopeKey,
          aluno_numero: Number(num),
          prefs: (prefs || []).filter(Boolean),
          updated_by: ctx.sessionMeta.userId || null,
          updated_at: new Date().toISOString(),
        }));
        if (prefEntries.length > 0) {
          const { error: prefErr } = await sb
            .from('career_preferences')
            .upsert(prefEntries, { onConflict: 'turma_id,stage_key,scope_key,aluno_numero' });
          if (prefErr) throw new Error(prefErr.message);
        }
      } else {
        const myNum = ctx.getEffectiveAlunoNumero();
        if (myNum) {
          const myPrefs = (store.prefs[myNum] || []).filter(Boolean);
          const { error: prefErr } = await sb.from('career_preferences').upsert(
            {
              turma_id: ctx.activeTurma.id,
              stage_key: stageKey,
              scope_key: scopeKey,
              aluno_numero: Number(myNum),
              prefs: myPrefs,
              updated_by: ctx.sessionMeta.userId || null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'turma_id,stage_key,scope_key,aluno_numero' }
          );
          if (prefErr) throw new Error(prefErr.message);
        } else if (!canSlots) {
          setEstagioStatus('Sua conta não tem matrícula vinculada. Peça suporte ao administrador.');
          return;
        }
      }

      const now = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      setEstagioStatus(
        canAllPrefs
          ? `Vagas e escolhas salvas às ${now}`
          : canSlots
          ? `Vagas provisórias e suas preferências salvas às ${now}`
          : `Preferências salvas às ${now}`,
        true
      );
    } catch (err) {
      setEstagioStatus(`Erro ao salvar: ${err.message}`);
    }
    return;
  }

  try {
    const key = ctx.getCareerStoreKey(ctx.activeCareerStage.key);
    localStorage.setItem(key, JSON.stringify(ctx.state.estagioData));
    const now = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    setEstagioStatus(`Salvo localmente às ${now}`, true);
  } catch {
    setEstagioStatus('Erro ao salvar no navegador.');
  }
}

export function renderEstagioResult(ctx) {
  const scopeKey = getActiveCareerScope(ctx);
  const store = getEstagioCursoStore(ctx, scopeKey);
  const ranked = getEstagioRankedAlunos(ctx, scopeKey);

  const tbody = document.getElementById('estagioResultadoBody');
  const ocupacaoEl = document.getElementById('estagioOcupacaoVagas');
  const kpisEl = document.getElementById('estagioResultadoKPIs');
  if (!tbody) return;

  const remaining = new Map(store.vagas.map((v) => [v.nome, v.qtd]));
  const assignedByVaga = new Map(store.vagas.map((v) => [v.nome, []]));

  let alocados = 0;
  let primeiraOpcao = 0;

  const rows = ranked
    .map((a, idx) => {
      const prefs = (store.prefs[a.numero] || []).filter(Boolean);
      let chosen = null;
      let chosenRank = null;

      for (let i = 0; i < prefs.length; i++) {
        const loc = prefs[i];
        if ((remaining.get(loc) || 0) > 0) {
          remaining.set(loc, remaining.get(loc) - 1);
          assignedByVaga.get(loc)?.push(`${idx + 1}º ${ctx.getStudentDisplayName(a)}`);
          chosen = loc;
          chosenRank = i + 1;
          alocados++;
          if (chosenRank === 1) primeiraOpcao++;
          break;
        }
      }

      const prefBadge = chosen
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${chosenRank === 1 ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-blue-500/15 text-blue-300 border border-blue-500/30'}">${chosenRank}ª opção</span>`
        : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-400">${prefs.length ? 'Esgotadas' : 'Sem escolha'}</span>`;

      const score = getEstagioScore(ctx, a);
      return `
        <tr class="table-hover-row border-b border-slate-800/40">
          <td class="py-2.5 px-2.5 sm:px-3 font-mono-numbers font-bold text-slate-300">${idx + 1}º</td>
          <td class="py-2.5 px-3 sm:px-4 font-bold text-slate-100">
            <div>${escapeHtml(ctx.getStudentDisplayName(a, { showSelfPrivacyHint: true }))}</div>
            <div class="sm:hidden text-[10px] font-mono-numbers text-blue-400">CR ${fmtNum(score)}</div>
          </td>
          <td class="hidden sm:table-cell py-2.5 px-3 text-right font-mono-numbers text-blue-400 font-bold">${fmtNum(score)}</td>
          <td class="py-2.5 px-3 sm:px-4 font-bold ${chosen ? 'text-cyan-300' : 'text-slate-500'}">${chosen ? escapeHtml(chosen) : 'Não alocado'}</td>
          <td class="py-2.5 px-2.5 sm:px-3 text-center">${prefBadge}</td>
        </tr>
      `;
    })
    .join('');

  tbody.innerHTML = rows || '<tr><td colspan="5" class="py-6 text-center text-slate-500">Nenhum aluno encontrado para este curso.</td></tr>';

  if (kpisEl) {
    kpisEl.innerHTML = `
      <span class="px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-mono-numbers">Alocados: ${alocados}/${ranked.length}</span>
      <span class="px-2.5 py-1 rounded-xl bg-blue-500/15 text-blue-300 border border-blue-500/30 font-mono-numbers">1ª opção: ${primeiraOpcao}</span>
    `;
  }

  if (ocupacaoEl) {
    ocupacaoEl.innerHTML =
      store.vagas
        .map((v) => {
          const ocupados = assignedByVaga.get(v.nome) || [];
          const rest = remaining.get(v.nome) || 0;
          return `
            <div class="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1.5">
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="font-bold text-slate-100 truncate">${escapeHtml(v.nome)}</span>
                <span class="font-mono-numbers font-bold ${rest === 0 ? 'text-amber-300' : 'text-emerald-400'}">${ocupados.length}/${Number(v.qtd) || 0} ocupadas</span>
              </div>
              <div class="text-[11px] text-slate-400">${ocupados.length ? ocupados.map(escapeHtml).join(' · ') : 'Ninguém alocado ainda'}</div>
            </div>
          `;
        })
        .join('') ||
      '<div class="p-4 rounded-xl border border-dashed border-slate-800 text-xs text-slate-500 text-center">Cadastre vagas para ver a ocupação.</div>';
  }
}

export function renderEstagioTab(ctx) {
  if (!ctx.activeCareerStage?.enabled) return;
  const scopeKey = getActiveCareerScope(ctx);
  const store = getEstagioCursoStore(ctx, scopeKey);
  const ranked = getEstagioRankedAlunos(ctx, scopeKey);
  const canSlots = canManageCareerSlots(ctx);
  const canAllPrefs = canManageAllPrefs(ctx);
  const myNum = ctx.getEffectiveAlunoNumero();
  const myAluno = myNum !== null ? ctx.DATA.alunos.find((a) => String(a.numero) === String(myNum)) : null;

  if (!canAllPrefs && myNum !== null && ctx.state.estagioExpandedAluno === null) {
    ctx.state.estagioExpandedAluno = Number(myNum);
  }

  const rtPill = document.getElementById('careerRealtimePill');
  const idNotice = document.getElementById('careerIdentityNotice');
  const saveLbl = document.getElementById('btnEstagioSalvarLabel');
  const roNotice = document.getElementById('careerVagasReadOnlyNotice');
  const addForm = document.getElementById('formAddEstagioVaga');
  const importLbl = document.getElementById('lblEstagioImportBtn');
  const exportBtn = document.getElementById('btnEstagioExport');

  if (rtPill) {
    rtPill.innerHTML =
      ctx.sessionMeta.mode === 'supabase'
        ? '<span class="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span><span>Sincronizado</span>'
        : '<span class="w-2 h-2 rounded-full bg-amber-400 inline-block"></span><span>Simulação Local</span>';
  }
  if (idNotice) {
    if (canAllPrefs) {
      idNotice.innerHTML = '<span class="text-emerald-300 font-semibold">Edição liberada:</span> você pode atualizar locais, vagas e preferências desta turma.';
    } else if (canSlots && myAluno) {
      idNotice.innerHTML = `Logado como <strong class="text-cyan-300">${escapeHtml(myAluno.nome)}</strong> (Nº ${Number(myAluno.numero)}) — você pode editar <strong>nomes/quantidades das vagas provisórias</strong> e <strong>sua própria lista de preferências</strong>.`;
    } else if (canSlots) {
      idNotice.innerHTML = '<span class="text-amber-300">Você pode editar nomes e quantidades das vagas provisórias. Conta sem matrícula vinculada para preferências.</span>';
    } else if (myAluno) {
      idNotice.innerHTML = `Logado como <strong class="text-cyan-300">${escapeHtml(myAluno.nome)}</strong> (Nº ${Number(myAluno.numero)}) — edite abaixo <strong>apenas as suas preferências</strong> e salve.`;
    } else {
      idNotice.innerHTML = '<span class="text-amber-300">Sua conta ainda não está vinculada a uma matrícula — modo somente leitura.</span>';
    }
  }
  if (saveLbl) {
    saveLbl.textContent = canAllPrefs
      ? 'Salvar Vagas e Escolhas'
      : canSlots
      ? 'Salvar Vagas e Preferências'
      : 'Salvar Preferências';
  }
  roNotice?.classList.toggle('hidden', canSlots);
  addForm?.classList.toggle('hidden', !canSlots);
  importLbl?.classList.toggle('hidden', !canAllPrefs);
  exportBtn?.classList.toggle('hidden', !canAllPrefs);

  const vagasEl = document.getElementById('estagioVagasList');
  const resumoEl = document.getElementById('estagioVagasResumo');
  const alunosEl = document.getElementById('estagioAlunosList');
  const statusBanner = document.getElementById('careerVagasStatusBanner');
  const statusText = document.getElementById('careerVagasStatusText');
  const provToggleWrap = document.getElementById('careerProvisionalToggleWrap');
  const provChk = document.getElementById('chkCareerVagasProvisional');

  const isProvisional = store.isProvisional !== false;
  const isFromDb = Boolean(store._fromDb);
  if (provToggleWrap) provToggleWrap.classList.toggle('hidden', !canAllPrefs);
  if (provChk) provChk.checked = isProvisional;
  if (statusBanner && statusText) {
    const isEstagioStage = ctx.activeCareerStage?.key === 'estagio';
    if (!isFromDb && ctx.sessionMeta.mode === 'supabase') {
      statusBanner.className = 'p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-center justify-between gap-2 flex-wrap';
      statusText.textContent = isEstagioStage
        ? 'Vagas provisórias (sujeitas a alteração) — alunos podem editar nomes e quantidades.'
        : 'Simulação inicial — vagas oficiais ainda não divulgadas.';
    } else if (isProvisional) {
      statusBanner.className = 'p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-center justify-between gap-2 flex-wrap';
      statusText.textContent = isEstagioStage
        ? 'Vagas provisórias (sujeitas a alteração) — alunos podem editar nomes e quantidades.'
        : 'Vagas provisórias (sujeitas a alteração).';
    } else {
      statusBanner.className = 'p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200 flex items-center justify-between gap-2 flex-wrap';
      statusText.textContent = 'Vagas oficiais confirmadas.';
    }
  }

  const totalVagas = store.vagas.reduce((s, v) => s + (v.qtd || 0), 0);
  if (resumoEl) {
    const falta = totalVagas > 0 && totalVagas < ranked.length;
    resumoEl.innerHTML = `${totalVagas} vaga(s) em ${store.vagas.length} local(is) · ${ranked.length} alunos${falta ? ` <span class="text-rose-400">(-${ranked.length - totalVagas})</span>` : ''}`;
  }

  if (vagasEl) {
    if (store.vagas.length === 0) {
      vagasEl.innerHTML = `<div class="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">Nenhuma vaga cadastrada para ${escapeHtml(scopeKey)}.${canSlots ? ' Adicione acima.' : ' Aguardando cadastro pela coordenação.'}</div>`;
    } else if (!canSlots) {
      vagasEl.innerHTML = store.vagas
        .map(
          (v) => `
        <div class="p-2.5 rounded-xl bg-slate-900/75 border border-slate-800 flex items-center justify-between gap-2 text-xs">
          <span class="font-bold text-slate-100 truncate">${escapeHtml(v.nome)}</span>
          <span class="px-2.5 py-0.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 font-mono-numbers font-bold text-cyan-300 shrink-0">${Number(v.qtd) || 0} vaga${v.qtd > 1 ? 's' : ''}</span>
        </div>
      `
        )
        .join('');
    } else {
      vagasEl.innerHTML = store.vagas
        .map(
          (v, idx) => `
        <div class="p-2 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-2 text-xs">
          <input type="text" data-vaga-name="${idx}" value="${escapeHtml(v.nome)}" class="flex-1 min-w-0 bg-slate-950/80 border border-slate-700/70 rounded-lg px-2.5 py-1.5 font-bold text-slate-100 text-xs focus:outline-none focus:ring-1 focus:ring-cyan-500" title="Editar nome do local" />
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" data-vaga-dec="${idx}" class="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold flex items-center justify-center">-</button>
            <input type="number" min="1" max="99" data-vaga-qtd="${idx}" value="${Number(v.qtd) || 1}" class="w-11 h-7 text-center font-mono-numbers font-bold text-cyan-300 bg-slate-950/80 border border-slate-700/70 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-cyan-500" title="Quantidade de vagas" />
            <button type="button" data-vaga-inc="${idx}" class="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold flex items-center justify-center">+</button>
            <button type="button" data-vaga-del="${idx}" class="ml-0.5 w-7 h-7 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition flex items-center justify-center" title="Remover vaga">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
      `
        )
        .join('');

      vagasEl.querySelectorAll('input[data-vaga-name]').forEach((inp) => {
        inp.addEventListener('change', () => {
          const i = parseInt(inp.getAttribute('data-vaga-name'), 10);
          const newName = inp.value.trim();
          if (!store.vagas[i]) return;
          if (!newName) {
            inp.value = store.vagas[i].nome;
            return;
          }
          const oldName = store.vagas[i].nome;
          if (oldName === newName) return;
          const dup = store.vagas.some((x, j) => j !== i && x.nome.toLowerCase() === newName.toLowerCase());
          if (dup) {
            inp.value = oldName;
            setEstagioStatus(`Já existe uma vaga chamada "${newName}".`);
            return;
          }
          store.vagas[i].nome = newName;
          Object.keys(store.prefs).forEach((num) => {
            store.prefs[num] = (store.prefs[num] || []).map((p) => (p === oldName ? newName : p));
          });
          setEstagioStatus('Alterações não salvas — clique em Salvar');
          renderEstagioTab(ctx);
        });
      });

      vagasEl.querySelectorAll('input[data-vaga-qtd]').forEach((inp) => {
        inp.addEventListener('change', () => {
          const i = parseInt(inp.getAttribute('data-vaga-qtd'), 10);
          const val = Math.max(1, parseInt(inp.value || '1', 10) || 1);
          if (store.vagas[i]) {
            store.vagas[i].qtd = val;
            setEstagioStatus('Alterações não salvas — clique em Salvar');
            renderEstagioTab(ctx);
          }
        });
      });

      vagasEl.querySelectorAll('button[data-vaga-dec]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = parseInt(btn.getAttribute('data-vaga-dec'), 10);
          if (store.vagas[i] && store.vagas[i].qtd > 1) {
            store.vagas[i].qtd--;
            setEstagioStatus('Alterações não salvas — clique em Salvar');
            renderEstagioTab(ctx);
          }
        });
      });
      vagasEl.querySelectorAll('button[data-vaga-inc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = parseInt(btn.getAttribute('data-vaga-inc'), 10);
          if (store.vagas[i]) {
            store.vagas[i].qtd++;
            setEstagioStatus('Alterações não salvas — clique em Salvar');
            renderEstagioTab(ctx);
          }
        });
      });
      vagasEl.querySelectorAll('button[data-vaga-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = parseInt(btn.getAttribute('data-vaga-del'), 10);
          const removed = store.vagas.splice(i, 1)[0];
          if (removed) {
            Object.keys(store.prefs).forEach((num) => {
              store.prefs[num] = (store.prefs[num] || []).filter((name) => name !== removed.nome);
            });
          }
          setEstagioStatus('Alterações não salvas — clique em Salvar');
          renderEstagioTab(ctx);
        });
      });
    }
  }

  if (alunosEl) {
    const vagaNames = store.vagas.map((v) => v.nome);
    const vagaNameSet = new Set(vagaNames);
    const maxOpts = getMaxCareerPrefsCount(vagaNames.length, ranked.length);

    const prefsTitleEl = document.getElementById('careerPrefsTitle');
    const prefsSubEl = document.getElementById('careerPrefsSubtitle');
    if (prefsTitleEl) {
      prefsTitleEl.textContent =
        maxOpts > 0
          ? `2. Classificação e Preferências (até ${maxOpts} ${maxOpts === 1 ? 'opção' : 'opções'})`
          : '2. Classificação e Preferências';
    }
    if (prefsSubEl) {
      prefsSubEl.textContent =
        maxOpts > 0
          ? `Toque em um aluno para definir sua ordem (1ª a ${maxOpts}ª opção).`
          : 'Aguardando cadastro de vagas para definir ordem de escolha.';
    }

    alunosEl.innerHTML = ranked
      .map((a, idx) => {
        const score = getEstagioScore(ctx, a);
        const rawPrefs = store.prefs[a.numero] || [];
        const prefs = rawPrefs.slice(0, maxOpts);
        const orphanPrefs = rawPrefs.filter((p) => p && !vagaNameSet.has(p));
        const filled = prefs.filter((p) => p && vagaNameSet.has(p));
        const isSelf = myNum !== null && String(myNum) === String(a.numero);
        const canEditThis = canEditAlunoPrefs(ctx, a.numero);
        const isExpanded = canEditThis && ctx.state.estagioExpandedAluno === a.numero;

        const summaryText =
          filled.length > 0
            ? filled.slice(0, 3).map((p, i) => `${i + 1}ª ${p}`).join(' · ') + (filled.length > 3 ? ` (+${filled.length - 3})` : '')
            : 'Sem preferências definidas';

        const cardBorder = isSelf
          ? 'border-emerald-500/60 ring-1 ring-emerald-500/20'
          : isExpanded
          ? 'border-cyan-500/50'
          : 'border-slate-800';

        return `
          <div class="rounded-xl bg-slate-900/70 border ${cardBorder} overflow-hidden" data-career-aluno-card="${Number(a.numero)}">
            <button type="button" data-estagio-toggle="${Number(a.numero)}" ${canEditThis ? '' : 'disabled'} class="w-full p-3 text-left flex items-center justify-between gap-3 ${canEditThis ? 'hover:bg-slate-800/40 cursor-pointer' : 'cursor-default'} transition">
              <div class="flex items-center gap-3 min-w-0">
                <span class="w-7 h-7 rounded-lg bg-slate-800 text-cyan-300 font-extrabold text-xs flex items-center justify-center font-mono-numbers shrink-0">${idx + 1}º</span>
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-xs font-bold text-slate-100 truncate">${escapeHtml(ctx.getStudentDisplayName(a))}</span>
                    ${isSelf ? '<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-extrabold">Você</span>' : ''}
                    ${orphanPrefs.length ? '<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold">Revisar</span>' : ''}
                    <span class="text-[10px] font-mono-numbers text-blue-400 font-bold">${fmtNum(score)}</span>
                    ${getVinculoBadge(a.vinculo)}
                  </div>
                  <div class="text-[11px] text-slate-400 truncate mt-0.5">${escapeHtml(summaryText)}</div>
                </div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono-numbers ${filled.length ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30' : 'bg-slate-800 text-slate-400'}">${filled.length}/${maxOpts}</span>
                ${canEditThis ? `<i data-lucide="${isExpanded ? 'chevron-up' : 'chevron-down'}" class="w-4 h-4 text-slate-400"></i>` : '<i data-lucide="lock" class="w-3.5 h-3.5 text-slate-600"></i>'}
              </div>
            </button>

            ${
              isExpanded
                ? `
              <div class="p-3 pt-2 border-t border-slate-800/80 bg-slate-950/50 space-y-2">
                ${
                  orphanPrefs.length
                    ? `<div class="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">Vagas alteradas — removida(s): <strong>${orphanPrefs.map(escapeHtml).join(', ')}</strong>. Revise sua lista e salve.</div>`
                    : ''
                }
                ${
                  vagaNames.length === 0
                    ? '<div class="text-xs text-amber-300">Nenhuma vaga cadastrada na coluna 1.</div>'
                    : `
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    ${Array.from({ length: maxOpts }, (_, optIdx) => {
                      const curVal = vagaNameSet.has(prefs[optIdx]) ? prefs[optIdx] : '';
                      const usedElsewhere = new Set(prefs.filter((v, i) => v && vagaNameSet.has(v) && i !== optIdx));
                      return `
                        <div class="flex items-center gap-1.5">
                          <span class="w-8 text-[11px] font-mono-numbers font-bold text-slate-400 shrink-0">${optIdx + 1}ª op.</span>
                          <select data-pref-aluno="${Number(a.numero)}" data-pref-idx="${optIdx}" class="flex-1 min-w-0 text-xs bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none focus:ring-1 focus:ring-cyan-500">
                            <option value="">— Nenhuma —</option>
                            ${vagaNames
                              .map(
                                (vn) =>
                                  `<option value="${escapeHtml(vn)}" ${curVal === vn ? 'selected' : ''} ${usedElsewhere.has(vn) ? 'disabled' : ''}>${escapeHtml(vn)}${usedElsewhere.has(vn) ? ' (já escolhida)' : ''}</option>`
                              )
                              .join('')}
                          </select>
                        </div>
                      `;
                    }).join('')}
                  </div>
                  <div class="flex items-center justify-between gap-2 pt-1">
                    <button type="button" data-pref-clear="${Number(a.numero)}" class="text-[11px] text-rose-400 hover:text-rose-300 font-semibold">Limpar opções</button>
                    ${isSelf ? `<button type="button" data-pref-save-self="${Number(a.numero)}" class="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition">Salvar Preferências</button>` : ''}
                  </div>
                `
                }
              </div>
            `
                : ''
            }
          </div>
        `;
      })
      .join('');

    alunosEl.querySelectorAll('button[data-estagio-toggle]:not([disabled])').forEach((btn) => {
      btn.addEventListener('click', () => {
        const num = parseInt(btn.getAttribute('data-estagio-toggle'), 10);
        ctx.state.estagioExpandedAluno = ctx.state.estagioExpandedAluno === num ? null : num;
        renderEstagioTab(ctx);
      });
    });

    alunosEl.querySelectorAll('select[data-pref-aluno]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const num = parseInt(sel.getAttribute('data-pref-aluno'), 10);
        if (!canEditAlunoPrefs(ctx, num)) return;
        const optIdx = parseInt(sel.getAttribute('data-pref-idx'), 10);
        const arr = [...(store.prefs[num] || [])];
        while (arr.length <= optIdx) arr.push('');
        arr[optIdx] = e.target.value;
        store.prefs[num] = arr;
        setEstagioStatus('Alterações não salvas — clique em Salvar');
        renderEstagioTab(ctx);
      });
    });

    alunosEl.querySelectorAll('button[data-pref-clear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const num = parseInt(btn.getAttribute('data-pref-clear'), 10);
        if (!canEditAlunoPrefs(ctx, num)) return;
        store.prefs[num] = [];
        setEstagioStatus('Alterações não salvas — clique em Salvar');
        renderEstagioTab(ctx);
      });
    });

    alunosEl.querySelectorAll('button[data-pref-save-self]').forEach((btn) => {
      btn.addEventListener('click', () => saveEstagioData(ctx));
    });
  }

  renderEstagioResult(ctx);
  refreshIcons();
}

export function initEstagioTab(ctx) {
  if (!ctx.activeCareerStage?.enabled) {
    ctx.actions.switchTab?.('overview');
    return;
  }
  const selCurso = document.getElementById('selectEstagioCurso');
  const selCrit = document.getElementById('selectEstagioCriterio');
  if (!selCurso) return;

  syncCareerStageTab(ctx);

  const demoWrap = document.getElementById('demoCareerRoleWrap');
  const demoSel = document.getElementById('selectDemoCareerRole');
  if (demoWrap) demoWrap.classList.toggle('hidden', ctx.sessionMeta.mode !== 'demo');

  if (!ctx.state.estagioInitialized) {
    ctx.state.estagioInitialized = true;
    selCurso.innerHTML = (ctx.DATA.metadata.cursos || [])
      .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join('');
    selCurso.value = ctx.state.estagioCurso;
    if (selCrit) selCrit.value = ctx.state.estagioCriterio;

    demoSel?.addEventListener('change', (e) => {
      ctx.demoCareerViewAs = e.target.value || 'gestor';
      ctx.state.estagioExpandedAluno = ctx.demoCareerViewAs === 'viewer' ? ctx.getEffectiveAlunoNumero() : null;
      const hideGestao = ctx.demoCareerViewAs === 'viewer';
      document.getElementById('navTabGestaoBtn')?.classList.toggle('hidden', hideGestao);
      document.getElementById('drawerTabGestaoBtn')?.classList.toggle('hidden', hideGestao);
      renderEstagioTab(ctx);
    });

    selCurso.addEventListener('change', (e) => {
      ctx.state.estagioCurso = e.target.value;
      ctx.state.estagioExpandedAluno = null;
      renderEstagioTab(ctx);
    });

    selCrit?.addEventListener('change', (e) => {
      ctx.state.estagioCriterio = e.target.value;
      renderEstagioTab(ctx);
    });

    document.getElementById('chkCareerVagasProvisional')?.addEventListener('change', (e) => {
      if (!canManageAllPrefs(ctx)) return;
      const store = getEstagioCursoStore(ctx, getActiveCareerScope(ctx));
      store.isProvisional = !!e.target.checked;
      setEstagioStatus(
        store.isProvisional
          ? 'Marcado como Vagas Provisórias — clique em Salvar'
          : 'Marcado como Vagas Oficiais — clique em Salvar'
      );
      renderEstagioTab(ctx);
    });

    document.getElementById('btnEstagioCopy')?.addEventListener('click', async () => {
      const scopeKey = getActiveCareerScope(ctx);
      const store = getEstagioCursoStore(ctx, scopeKey);
      const ranked = getEstagioRankedAlunos(ctx, scopeKey);
      const remaining = new Map(store.vagas.map((v) => [v.nome, v.qtd]));
      const headerScope = ctx.activeCareerStage.scopeMode === 'turma' ? ctx.activeTurma.nome || 'Turma' : scopeKey;
      const lines = [`*${ctx.activeCareerStage.tabLabel} · ${headerScope} (${getEstagioCriterioLabel(ctx)})*`];
      ranked.forEach((a, idx) => {
        const prefs = (store.prefs[a.numero] || []).filter(Boolean);
        let chosen = 'Não alocado';
        for (let i = 0; i < prefs.length; i++) {
          if ((remaining.get(prefs[i]) || 0) > 0) {
            remaining.set(prefs[i], remaining.get(prefs[i]) - 1);
            chosen = `${prefs[i]} (${i + 1}ª op.)`;
            break;
          }
        }
        lines.push(`${idx + 1}º ${ctx.getStudentDisplayName(a)} -> ${chosen}`);
      });
      try {
        await navigator.clipboard.writeText(lines.join('\n'));
        setEstagioStatus('Resultado copiado.', true);
      } catch {
        setEstagioStatus('Não foi possível copiar automaticamente.');
      }
    });

    document.getElementById('formAddEstagioVaga')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!canManageCareerSlots(ctx)) return;
      const inpNome = document.getElementById('inputNovaVagaNome');
      const inpQtd = document.getElementById('inputNovaVagaQtd');
      const nome = (inpNome?.value || '').trim();
      const qtd = Math.max(1, parseInt(inpQtd?.value || '1', 10) || 1);
      if (!nome) return;

      const store = getEstagioCursoStore(ctx, getActiveCareerScope(ctx));
      const existing = store.vagas.find((v) => v.nome.toLowerCase() === nome.toLowerCase());
      if (existing) existing.qtd += qtd;
      else store.vagas.push({ id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, nome, qtd });

      if (inpNome) inpNome.value = '';
      if (inpQtd) inpQtd.value = '1';
      setEstagioStatus('Alterações não salvas — clique em Salvar');
      renderEstagioTab(ctx);
    });

    document.getElementById('btnEstagioSalvar')?.addEventListener('click', () => saveEstagioData(ctx));

    document.getElementById('btnEstagioSimular')?.addEventListener('click', () => {
      renderEstagioResult(ctx);
      document.getElementById('estagioResultadoBody')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    document.getElementById('btnEstagioExport')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(ctx.state.estagioData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${ctx.activeCareerStage.key}_${ctx.activeTurma.id || 'ime'}_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });

    document.getElementById('inputEstagioImport')?.addEventListener('change', (e) => {
      if (!canManageAllPrefs(ctx)) return;
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.target.result || ''));
          if (parsed && typeof parsed === 'object') {
            ctx.state.estagioData = parsed;
            saveEstagioData(ctx);
            renderEstagioTab(ctx);
          }
        } catch {
          setEstagioStatus('Arquivo JSON inválido.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }

  if (ctx.sessionMeta.mode === 'supabase' && ctx.careerLoadedStageKey !== ctx.activeCareerStage.key) {
    loadCareerFromSupabase(ctx);
    subscribeCareerRealtime(ctx);
  } else {
    renderEstagioTab(ctx);
  }
}
