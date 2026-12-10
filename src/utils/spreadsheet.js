import { DEFAULT_CURSOS_IME, EDUCA_COURSE_MAP, EQUIV_GROUPS } from '../config/constants.js';
import { buildSemesterOrder } from '../utils/format.js';

export function convertEducaRawArrayToDataset(rawArr) {
  const toNum = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(String(v).trim().replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
  };

  const relAnos = new Set();
  const calYears = new Set();
  rawArr.forEach((a) => {
    (a?.notas || []).forEach((n) => {
      const s = String(n?.semestre || '').trim();
      if (/^[1-5]\.[12]$/.test(s)) relAnos.add(parseInt(s.split('.')[0], 10));
      else if (/^20\d\d\.[12]$/.test(s)) calYears.add(parseInt(s.split('.')[0], 10));
    });
  });
  const sortedCalYears = [...calYears].sort((a, b) => a - b);
  const maxRelAno = relAnos.size ? Math.max(...relAnos) : 0;
  const baseProfAno = maxRelAno >= 3 ? 3 : Math.max(3, maxRelAno + 1);
  const calYearMap = {};
  sortedCalYears.forEach((yr, idx) => {
    calYearMap[yr] = baseProfAno + idx;
  });

  const normSem = (sRaw) => {
    const s = String(sRaw || '').trim();
    if (/^[1-5]\.[12]$/.test(s)) return s;
    const m = s.match(/^(20\d\d)\.([12])$/);
    if (m) {
      const mappedAno = calYearMap[parseInt(m[1], 10)] || 3;
      return `${mappedAno}.${m[2]}`;
    }
    return s || '1.1';
  };

  const allSems = new Set();
  const allCursos = new Set();
  const alunos = rawArr
    .map((a) => {
      const num = parseInt(a.numero, 10);
      const rawCurso = String(a.curso || '').trim();
      const baseCurso = rawCurso.replace(/_CG$/i, '').trim();
      const curso = EDUCA_COURSE_MAP[baseCurso] || baseCurso || 'Ciclo Básico';
      const rawNotas = Array.isArray(a.notas) ? a.notas : [];
      const milCount = rawNotas.filter(
        (n) =>
          n?.militar ||
          n?.idCurso === 138 ||
          n?.idCurso === 139 ||
          /militar|\btfm\b|treinamento\s+f[ií]sico/i.test(String(n?.disciplina || ''))
      ).length;
      const hasUpper = rawNotas.some((n) => buildSemesterOrder(normSem(n?.semestre)) >= 3);
      const vinculo =
        /_CG/i.test(rawCurso) || milCount === 0
          ? 'CG'
          : milCount <= 4 && hasUpper
          ? 'Reserva'
          : 'Ativa';
      allCursos.add(curso);

      const discMap = new Map();
      rawNotas.forEach((n) => {
        const discFull = String(n?.disciplina || '').trim();
        if (!discFull) return;
        const sem = normSem(n.semestre);
        const ord = buildSemesterOrder(sem);
        allSems.add(sem);

        const codeMatch = discFull.match(/\(([A-Za-z0-9\-\s]+)\)$/);
        const codigo = codeMatch ? codeMatch[1].trim() : discFull.slice(0, 12);
        const nomeClean = discFull.replace(/\s*\([^)]+\)$/, '').trim();
        const isMil = Boolean(
          n.militar ||
            n.idCurso === 138 ||
            n.idCurso === 139 ||
            /militar|\btfm\b|treinamento\s+f[ií]sico/i.test(discFull)
        );

        const cols = Array.isArray(n.colunas) ? n.colunas : [];
        const items = Array.isArray(n.notas) ? n.notas : [];
        const vals = {};
        cols.forEach((c, idx) => {
          if (items[idx] && items[idx].valor !== undefined && items[idx].valor !== null && items[idx].valor !== '') {
            vals[c] = items[idx].valor;
          }
        });

        const extractSubAvg = (colName) => {
          const idx = cols.indexOf(colName);
          const item = idx >= 0 ? items[idx] : null;
          let v = toNum(vals[colName]);
          if (v === null && item && Array.isArray(item.avaliacoesParciais) && item.avaliacoesParciais.length) {
            const calc = item.avaliacoesParciais.find((p) => p?.calculada && toNum(p.valorAvaliacao) !== null);
            if (calc) v = toNum(calc.valorAvaliacao);
            else {
              const ps = item.avaliacoesParciais.map((p) => toNum(p?.valorAvaliacao)).filter((x) => x !== null);
              if (ps.length) v = Math.round((ps.reduce((s, x) => s + x, 0) / ps.length) * 100) / 100;
            }
          }
          return v;
        };

        let ve = extractSubAvg('VE');
        const mve = extractSubAvg('MVE');
        const isPratica = Boolean(mve !== null || cols.includes('MVE'));
        if (ve === null && mve !== null) ve = mve;
        const vc = toNum(vals.VC);
        const vf = toNum(vals.VF);
        let med = toNum(vals.MED);
        const erp = toNum(vals.ERP);
        const ero = toNum(vals.ERO);
        const nf = toNum(n.nf ?? vals.NF);
        if (med === null && ve !== null && vc !== null && vf !== null) {
          med = Math.round(((ve + vc + 2 * vf) / 4) * 100) / 100;
        }

        const isNfOnly = nf !== null && ve === null && vc === null && vf === null && mve === null;
        let notaEfetiva = null;
        let isParcial = true;
        let situacao = 'Em Andamento (Parcial)';
        if (isPratica) {
          notaEfetiva = mve ?? ve ?? nf;
          isParcial = notaEfetiva === null;
          situacao = notaEfetiva === null ? 'Em Andamento (Parcial)' : notaEfetiva >= 5.0 ? 'Aprovado' : 'Reprovado';
        } else if (vf !== null || isNfOnly) {
          notaEfetiva = nf ?? med;
          isParcial = notaEfetiva === null;
          if (notaEfetiva !== null) {
            situacao = (isNfOnly ? notaEfetiva >= 5.0 : notaEfetiva >= 5.0 && vf >= 4.0) ? 'Aprovado' : 'Reprovado';
          }
        } else {
          const pVals = [mve ?? ve, vc].filter((v) => v !== null);
          notaEfetiva = pVals.length ? Math.round((pVals.reduce((s, x) => s + x, 0) / pVals.length) * 100) / 100 : null;
        }

        const ciclo = isMil ? 'Militar' : ord <= 4 ? 'Básico' : 'Profissional';
        const entry = {
          semestre: sem,
          semestreOrdem: ord,
          disciplina: discFull,
          nome: nomeClean,
          codigo,
          grupoEquivalente: EQUIV_GROUPS[codigo] || nomeClean,
          tipo: ciclo,
          ciclo,
          militar: isMil,
          ve,
          vc,
          vf,
          med,
          erp,
          ero,
          nf,
          notaEfetiva,
          isParcial,
          isPratica,
          mve,
          _manualNf: isNfOnly,
          situacao,
        };
        discMap.set(`${sem}||${codigo}`, entry);
      });

      return {
        numero: num,
        nome: String(a.nome || `Aluno #${num}`).trim(),
        curso,
        cg: vinculo === 'CG',
        reserva: vinculo === 'Reserva',
        vinculo,
        mediaGraduacao: 0,
        mediaGeral: 0,
        mediaMilitar: vinculo === 'CG' ? null : 0,
        media32: null,
        disciplinas: [...discMap.values()],
        evolucao: [],
      };
    })
    .filter((a) => Number.isFinite(a.numero));

  const sortedSems = [...allSems].sort((a, b) => buildSemesterOrder(a) - buildSemesterOrder(b));
  return {
    metadata: {
      turma: 'Importação Educa',
      semestreAtual: sortedSems[sortedSems.length - 1] || '1.1',
      semestres: sortedSems,
      cursos: [...allCursos].sort(),
    },
    alunos,
    disciplinas: [],
    _fromEducaRaw: true,
    _fromSpreadsheet: true,
  };
}

export function parseLocalDatasetText(text) {
  const trimmed = String(text || '').trim();
  if (trimmed.startsWith('[')) {
    const parsedArr = JSON.parse(trimmed);
    if (Array.isArray(parsedArr) && parsedArr.length > 0 && parsedArr[0] && ('notas' in parsedArr[0] || 'numero' in parsedArr[0])) {
      return convertEducaRawArrayToDataset(parsedArr);
    }
  }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Arquivo inválido: não foi encontrado um objeto JSON.');
  }
  const parsed = JSON.parse(trimmed.slice(start, end + 1));
  if (!parsed || !Array.isArray(parsed.alunos) || !parsed.metadata) {
    throw new Error('Estrutura de dataset inválida (esperado metadata e alunos).');
  }
  return parsed;
}

export function downloadLocalSpreadsheetTemplate(onError) {
  if (!window.XLSX) {
    if (onError) onError('Biblioteca de planilhas (SheetJS) ainda não carregou.');
    return;
  }
  const sampleRows = [
    { Matricula: 28001, Nome: 'ALUNO EXEMPLO', Curso: 'Computação', Vinculo: 'Ativa', Semestre: '3.1', Codigo: '09301', Disciplina: 'ESTRUTURAS DE DADOS', Tipo: 'Profissional', VE: 8.5, VC: 8.0, VF: 9.0, MVE: '', NF: '' },
    { Matricula: 28001, Nome: 'ALUNO EXEMPLO', Curso: 'Computação', Vinculo: 'Ativa', Semestre: '3.2', Codigo: '09310', Disciplina: 'BANCO DE DADOS', Tipo: 'Profissional', VE: 9.0, VC: 8.5, VF: '', MVE: '', NF: '' },
    { Matricula: 28001, Nome: 'ALUNO EXEMPLO', Curso: 'Computação', Vinculo: 'Ativa', Semestre: '3.2', Codigo: '09315', Disciplina: 'LABORATÓRIO DE SISTEMAS DIGITAIS', Tipo: 'Prática', VE: 9.2, VC: '', VF: '', MVE: 9.2, NF: '' },
    { Matricula: 28002, Nome: 'LUCAS ALMEIDA', Curso: 'Computação', Vinculo: 'Ativa', Semestre: '3.1', Codigo: '09301', Disciplina: 'ESTRUTURAS DE DADOS', Tipo: 'Profissional', VE: 7.5, VC: 7.0, VF: 8.0, MVE: '', NF: '' },
    { Matricula: 28002, Nome: 'LUCAS ALMEIDA', Curso: 'Computação', Vinculo: 'Ativa', Semestre: '3.2', Codigo: '09310', Disciplina: 'BANCO DE DADOS', Tipo: 'Profissional', VE: 7.8, VC: 8.2, VF: '', MVE: '', NF: '' },
    { Matricula: 28003, Nome: 'MARIANA COSTA', Curso: 'Eletrônica', Vinculo: 'Reserva', Semestre: '3.2', Codigo: '07320', Disciplina: 'CIRCUITOS ELETRÔNICOS', Tipo: 'Profissional', VE: 8.8, VC: 9.0, VF: '', MVE: '', NF: '' },
  ];
  const instructions = [
    { Coluna: 'Matricula', Obrigatorio: 'Sim (ou Nome)', Descricao: 'Número de matrícula do aluno (ex: 28001)' },
    { Coluna: 'Nome', Obrigatorio: 'Sim', Descricao: 'Nome ou nome de guerra do aluno' },
    { Coluna: 'Curso', Obrigatorio: 'Opcional', Descricao: 'Engenharia ou Ciclo Básico (ex: Computação, Eletrônica, Ciclo Básico)' },
    { Coluna: 'Vinculo', Obrigatorio: 'Opcional', Descricao: 'Ativa, Reserva ou CG (padrão: Ativa)' },
    { Coluna: 'Semestre', Obrigatorio: 'Opcional', Descricao: 'Período no formato Ano.Semestre (ex: 1.1, 2.2, 3.2). Padrão: 3.2' },
    { Coluna: 'Codigo', Obrigatorio: 'Sim (ou Disciplina)', Descricao: 'Código da matéria (ex: 09310)' },
    { Coluna: 'Disciplina', Obrigatorio: 'Sim', Descricao: 'Nome da matéria (ex: BANCO DE DADOS)' },
    { Coluna: 'Tipo', Obrigatorio: 'Opcional', Descricao: 'Profissional, Básico, Militar ou Prática (matérias práticas usam apenas VE/MVE)' },
    { Coluna: 'VE / VC / VF / MVE / NF', Obrigatorio: 'Opcional', Descricao: 'Notas de 0 a 10 (aceita vírgula ou ponto). Deixe em branco o que ainda não saiu.' },
  ];
  const wb = window.XLSX.utils.book_new();
  const wsNotas = window.XLSX.utils.json_to_sheet(sampleRows);
  const wsInst = window.XLSX.utils.json_to_sheet(instructions);
  window.XLSX.utils.book_append_sheet(wb, wsNotas, 'Notas');
  window.XLSX.utils.book_append_sheet(wb, wsInst, 'Instrucoes');
  window.XLSX.writeFile(wb, 'modelo_notas_ime.xlsx');
}

export function parseLocalSpreadsheetToDataset(arrayBuffer, fileName = 'Planilha Local') {
  if (!window.XLSX) {
    throw new Error('Biblioteca Excel (SheetJS) não carregada.');
  }
  const wb = window.XLSX.read(arrayBuffer, { type: 'array' });
  const sheetName = wb.SheetNames?.[0];
  if (!sheetName) throw new Error('Planilha sem abas.');
  const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });
  if (!rows.length) throw new Error('A primeira aba da planilha está vazia.');

  const cols = Object.keys(rows[0] || {});
  const normCol = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const findCol = (patterns) => cols.find((c) => patterns.some((p) => p.test(normCol(c)))) || '';

  const map = {
    numero: findCol([/^matr/, /^num/, /^n[º°o]?$/, /^id$/]),
    nome: findCol([/nome/, /aluno/, /guerra/]),
    curso: findCol([/curso/, /eng/, /espec/]),
    vinculo: findCol([/vinc/, /situacao_mil/]),
    semestre: findCol([/^sem/, /periodo/]),
    codigo: findCol([/^cod/, /sigla/]),
    disciplina: findCol([/disc/, /materia/, /assunto/]),
    tipo: findCol([/^tipo$/, /ciclo/, /natureza/]),
    ve: findCol([/^ve$/, /media_ve/]),
    vc: findCol([/^vc$/]),
    vf: findCol([/^vf$/]),
    mve: findCol([/^mve$/, /pratica/]),
    nf: findCol([/^nf$/, /nota_final/, /^media$/, /^final$/]),
  };

  if (!map.numero && !map.nome) {
    throw new Error('Não foi possível identificar a coluna de Nome ou Matrícula na planilha.');
  }
  if (!map.codigo && !map.disciplina) {
    throw new Error('Não foi possível identificar a coluna de Disciplina ou Código na planilha.');
  }

  const parseNum = (v) => {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    const n = parseFloat(String(v).replace(',', '.'));
    return Number.isNaN(n) ? null : Math.round(n * 100) / 100;
  };

  const alunosMap = new Map();
  const cursosSet = new Set();
  const semSet = new Set();

  rows.forEach((r, idx) => {
    const rawNum = map.numero ? String(r[map.numero] ?? '').trim() : '';
    const rawName = map.nome ? String(r[map.nome] ?? '').trim() : '';
    if (!rawNum && !rawName) return;

    const key = rawNum || normCol(rawName);
    let aluno = alunosMap.get(key);
    const cursoVal = (map.curso ? String(r[map.curso] ?? '').trim() : '') || 'Computação';
    const vincRaw = (map.vinculo ? String(r[map.vinculo] ?? '').trim() : '') || 'Ativa';
    const vinculo = ['Ativa', 'Reserva', 'CG'].includes(vincRaw) ? vincRaw : 'Ativa';
    cursosSet.add(cursoVal);

    if (!aluno) {
      const numero = parseInt(rawNum, 10) || 28000 + alunosMap.size + 1;
      aluno = {
        numero,
        nome: (rawName || `ALUNO ${numero}`).toUpperCase(),
        curso: cursoVal,
        cg: vinculo === 'CG',
        reserva: vinculo === 'Reserva',
        vinculo,
        mediaGraduacao: 0,
        mediaGeral: 0,
        mediaMilitar: vinculo === 'CG' ? null : 0,
        media32: null,
        concluidas: 0,
        matriculadas: 0,
        totalDisciplinas: 0,
        maiorNota: 0,
        menorNota: 0,
        evolucao: [],
        disciplinas: [],
        rankGraduacao: alunosMap.size + 1,
        rankGeral: alunosMap.size + 1,
        rankCurso: 1,
      };
      alunosMap.set(key, aluno);
    }

    const semRaw = (map.semestre ? String(r[map.semestre] ?? '').trim() : '') || '3.2';
    const sem = /^\d+\.\d+$/.test(semRaw) ? semRaw : '3.2';
    semSet.add(sem);

    const discName = (map.disciplina ? String(r[map.disciplina] ?? '').trim() : '').toUpperCase();
    const codRaw = map.codigo ? String(r[map.codigo] ?? '').trim() : '';
    if (!discName && !codRaw) return;
    const finalName = discName || codRaw.toUpperCase();
    const finalCod = codRaw || normCol(finalName).slice(0, 6).replace(/\s+/g, '').toUpperCase() || `D${idx + 1}`;

    const tipoRaw = (map.tipo ? String(r[map.tipo] ?? '').trim() : '') || 'Profissional';
    const isMil = /militar/i.test(tipoRaw);
    const mveVal = map.mve ? parseNum(r[map.mve]) : null;
    const isPrat = /pr[aá]tica/i.test(tipoRaw) || (mveVal !== null && parseNum(r[map.vc]) === null && parseNum(r[map.vf]) === null);
    const tipo = isMil ? 'Militar' : /b[aá]sico/i.test(tipoRaw) ? 'Básico' : 'Profissional';

    const veVal = map.ve ? parseNum(r[map.ve]) : null;
    const vcVal = isPrat ? null : map.vc ? parseNum(r[map.vc]) : null;
    const vfVal = isPrat ? null : map.vf ? parseNum(r[map.vf]) : null;
    const nfVal = map.nf ? parseNum(r[map.nf]) : null;

    aluno.disciplinas.push({
      semestre: sem,
      semestreOrdem: buildSemesterOrder(sem),
      disciplina: `${finalName} (${finalCod})`,
      nome: finalName,
      codigo: finalCod,
      grupoEquivalente: finalName,
      tipo,
      ciclo: isMil ? 'Militar' : tipo,
      militar: isMil,
      ve: veVal,
      vc: vcVal,
      vf: vfVal,
      med: null,
      erp: null,
      ero: null,
      nf: nfVal,
      notaEfetiva: null,
      isParcial: true,
      isPratica: isPrat,
      mve: isPrat ? mveVal ?? veVal : mveVal,
      _manualNf: nfVal !== null && vfVal === null && !isPrat,
      situacao: 'Em Andamento (Parcial)',
      mediaTurma: null,
      delta: null,
    });
  });

  const alunos = [...alunosMap.values()];
  if (!alunos.length) throw new Error('Nenhum aluno válido encontrado na planilha.');

  const semestres = [...semSet].sort((a, b) => buildSemesterOrder(a) - buildSemesterOrder(b));
  if (!semestres.length) semestres.push('3.2');
  const curSem = semestres[semestres.length - 1];
  const semestresNomes = {};
  semestres.forEach((s) => {
    semestresNomes[s] = `${buildSemesterOrder(s)}º Semestre (${s})`;
  });
  const cleanTitle = String(fileName || 'Planilha Local').replace(/\.[^.]+$/, '');

  return {
    _fromSpreadsheet: true,
    metadata: {
      titulo: `Painel Acadêmico • ${cleanTitle}`,
      turma: cleanTitle,
      semestreAtual: curSem,
      totalAlunos: alunos.length,
      totalDisciplinas: 0,
      mediaGraduacaoTurma: 0,
      mediaGeralTurma: 0,
      mediaMilitarTurma: 0,
      cursos: cursosSet.size ? [...cursosSet] : DEFAULT_CURSOS_IME,
      semestres,
      semestresNomes,
      vinculos: {
        Ativa: alunos.filter((a) => a.vinculo === 'Ativa').length,
        Reserva: alunos.filter((a) => a.vinculo === 'Reserva').length,
        CG: alunos.filter((a) => a.vinculo === 'CG').length,
      },
    },
    cursosComparativo: [],
    semestresBenchmark: [],
    disciplinas: [],
    alunos,
  };
}
