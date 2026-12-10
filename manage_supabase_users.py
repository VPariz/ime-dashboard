"""Gerenciador local de contas dos alunos no Supabase Auth (somente Super Admin).

Gera logins no padrão:
  - Nome composto/completo: "Aluno Exemplo 29" -> senha temporária aleatória forte (CSPRNG)
  - Nome de guerra (1 palavra): "Exemplo 28" -> senha temporária aleatória forte (CSPRNG)

Uso:
  # 1) Prévia local sem enviar nada (não precisa de chaves)
  python manage_supabase_users.py preview --turma turma_28 --file data.json

  # 2) Criar contas reais no Supabase Auth + user_roles (exige SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY)
  python manage_supabase_users.py provision --turma turma_28 --file data.json

  # 3) Resetar senha de um aluno que perdeu o acesso
  python manage_supabase_users.py reset --login "Exemplo 28"
"""

import argparse
import csv
from datetime import datetime, timezone
import gzip
import json
import math
import os
import re
import secrets
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


def strip_accents(text: str) -> str:
    return "".join(
        ch for ch in unicodedata.normalize("NFD", str(text or ""))
        if unicodedata.category(ch) != "Mn"
    )


def title_word(word: str) -> str:
    return word[:1].upper() + word[1:].lower() if word else ""


def generate_strong_temp_password(length: int = 12) -> str:
    """Gera senha temporária aleatória forte usando CSPRNG (secrets)."""
    upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"
    lower = "abcdefghijkmnopqrstuvwxyz"
    digits = "23456789"
    symbols = "!@#$%&*?"
    all_chars = upper + lower + digits + symbols
    chars = [
        secrets.choice(upper),
        secrets.choice(lower),
        secrets.choice(digits),
        secrets.choice(symbols),
    ]
    while len(chars) < max(10, length):
        chars.append(secrets.choice(all_chars))
    for i in range(len(chars) - 1, 0, -1):
        j = secrets.randbelow(i + 1)
        chars[i], chars[j] = chars[j], chars[i]
    return "".join(chars)


def build_default_credentials(nome: str, turma_id: str, legacy_password: bool = False) -> dict:
    m = re.search(r"\d+", str(turma_id or ""))
    turma_num = m.group(0) if m else "28"
    words = [w for w in re.sub(r"[^a-zA-Z0-9\s]", " ", strip_accents(nome)).split() if w]
    if len(words) >= 2:
        selected = [title_word(words[0]), title_word(words[-1])]
    else:
        selected = [title_word(words[0] if words else "Aluno")]

    login_display = " ".join([*selected, turma_num])
    underscore = "_".join([*selected, turma_num])
    return {
        "username": login_display,
        "email": f"{underscore.lower()}@ime.local",
        "password": f"senha_{underscore}" if legacy_password else generate_strong_temp_password(12),
    }


def normalize_login_to_email(raw_login: str) -> str:
    s = str(raw_login or "").strip()
    if "@" in s:
        return s.lower()
    under = re.sub(r"\s+", "_", re.sub(r"[^a-zA-Z0-9\s_]", "", strip_accents(s)).strip())
    return f"{under.lower()}@ime.local"


def load_alunos(file_path: Path, full_names_csv: Path | None = None, turma_id: str = "turma_28") -> list[dict]:
    if file_path.suffix.lower() == ".txt":
        m = re.search(r"\d+", str(turma_id or ""))
        base_num = (int(m.group(0)) * 1000) if m else 28000
        lines = [ln.strip() for ln in file_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
        alunos = [{"numero": base_num + i, "nome": nm} for i, nm in enumerate(lines, start=1)]
    else:
        raw = file_path.read_text(encoding="utf-8")
        start = raw.find("{")
        end = raw.rfind("}")
        data = json.loads(raw[start : end + 1])
        alunos = data.get("alunos", [])

    name_override = {}
    if full_names_csv and full_names_csv.exists():
        with full_names_csv.open("r", encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f)
            for row in reader:
                num = row.get("Matricula") or row.get("matricula") or row.get("numero")
                nome = row.get("NomeCompleto") or row.get("Nome") or row.get("nome")
                if num and nome:
                    name_override[int(str(num).strip())] = nome.strip()

    out = []
    for a in alunos:
        num = int(a["numero"])
        out.append({"numero": num, "nome": name_override.get(num, a["nome"])})
    return out


def sb_request(base_url: str, service_key: str, method: str, path: str, body: dict | list | None = None) -> dict | list:
    url = f"{base_url.rstrip('/')}{path}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
    }
    if path.startswith("/rest/v1/"):
        headers["Prefer"] = "resolution=merge-duplicates,return=representation"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            text = resp.read().decode("utf-8")
            return json.loads(text) if text else {}
    except urllib.error.HTTPError as e:
        err_text = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code} em {path}: {err_text}") from e


def require_env() -> tuple[str, str]:
    url = os.environ.get("SUPABASE_URL", "").strip() or "https://mjquvlhxvwowhdwoykgq.supabase.co"
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        print("Erro: defina SUPABASE_SERVICE_ROLE_KEY no ambiente.", file=sys.stderr)
        sys.exit(1)
    return url, key


def anonymize_dataset_dict(parsed: dict) -> dict:
    """Garante que o JSON enviado ao Storage tenha apenas 'Aluno #<numero>' e nenhum rascunho pessoal."""
    name_to_anon: dict[str, str] = {}
    client_only_aluno_keys = {
        "vfRiskSubjects", "maxVf32", "avgVf32", "vfRiskCount", "vfRiskLevel",
        "_perfilPublico", "_ativoNoPainel",
        "mediaGradPrevia", "mediaMilPrevia", "mediaGeralPrevia",
        "rankGradPrevia", "rankGeralPrevia", "rankCursoPrevia",
        "deltaRankGrad", "deltaRankGeral", "deltaRankCurso",
    }
    for al in parsed.get("alunos") or []:
        num = int(al["numero"])
        anon_label = f"Aluno #{num}"
        raw_nome = str(al.get("nome") or "").strip()
        raw_guerra = str(al.get("nomeGuerra") or "").strip()
        if raw_nome:
            name_to_anon[raw_nome.upper()] = anon_label
        if raw_guerra:
            name_to_anon[raw_guerra.upper()] = anon_label
        al["nome"] = anon_label
        if "nomeGuerra" in al:
            al["nomeGuerra"] = anon_label
        for ck in client_only_aluno_keys:
            al.pop(ck, None)
        for d in al.get("disciplinas") or []:
            if d.get("_hasPersonalDraft") and isinstance(d.get("_official"), dict):
                d.update(d["_official"])
            d.pop("_hasPersonalDraft", None)
            d.pop("_official", None)
            d.pop("_manualNf", None)

    for comp in parsed.get("cursosComparativo") or []:
        best = str(comp.get("melhorAluno") or "").strip()
        if best and best != "-":
            comp["melhorAluno"] = name_to_anon.get(best.upper(), "Aluno Anônimo")

    return parsed


def sync_student_profiles(base_url: str, service_key: str, turma_id: str, alunos: list[dict]) -> None:
    """Popula/atualiza nome_exibicao em student_profiles preservando perfil_publico existente."""
    if not alunos:
        return
    existing = sb_request(
        base_url,
        service_key,
        "GET",
        f"/rest/v1/student_profiles?select=aluno_numero,perfil_publico,consentimento_em&turma_id=eq.{urllib.parse.quote(turma_id)}",
    )
    existing_map = {int(r["aluno_numero"]): r for r in (existing or [])}
    now_iso = datetime.now(timezone.utc).isoformat()
    rows = []
    for a in alunos:
        num = int(a["numero"])
        prev = existing_map.get(num, {})
        rows.append({
            "turma_id": turma_id,
            "aluno_numero": num,
            "nome_exibicao": str(a["nome"]).strip(),
            "perfil_publico": bool(prev.get("perfil_publico", False)),
            "consentimento_em": prev.get("consentimento_em"),
            "updated_at": now_iso,
        })
    sb_request(
        base_url,
        service_key,
        "POST",
        "/rest/v1/student_profiles?on_conflict=turma_id,aluno_numero",
        rows,
    )
    print(f"[PROFILES OK] {len(rows)} perfis sincronizados em student_profiles ({turma_id})")


def upload_turma_dataset_to_storage(base_url: str, service_key: str, turma_id: str, file_path: Path, bucket: str = "ime-private") -> None:
    raw_text = file_path.read_text(encoding="utf-8")
    start = raw_text.find("{")
    end = raw_text.rfind("}")
    now_iso = datetime.now(timezone.utc).isoformat()
    parsed_for_storage = anonymize_dataset_dict(json.loads(raw_text[start : end + 1]))
    parsed_for_storage.setdefault("metadata", {})["updatedAt"] = now_iso
    raw_bytes = json.dumps(parsed_for_storage, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    gz_bytes = gzip.compress(raw_bytes, compresslevel=9)

    for obj_path, payload, ctype in [
        (f"{turma_id}/data.json.gz", gz_bytes, "application/gzip"),
        (f"{turma_id}/data.json", raw_bytes, "application/json"),
    ]:
        storage_url = f"{base_url.rstrip('/')}/storage/v1/object/{bucket}/{obj_path}"
        headers = {
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": ctype,
            "x-upsert": "true",
        }
        req = urllib.request.Request(storage_url, data=payload, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                resp.read()
            print(f"[STORAGE OK] {bucket}/{obj_path} ({len(payload) / 1024:.1f} KB)")
        except urllib.error.HTTPError as e:
            err_text = e.read().decode("utf-8", errors="replace")
            print(f"[STORAGE ERRO] {bucket}/{obj_path}: HTTP {e.code} {err_text}", file=sys.stderr)

    try:
        sb_request(base_url, service_key, "PATCH", f"/rest/v1/turmas?id=eq.{urllib.parse.quote(turma_id)}", {"updated_at": now_iso})
        print(f"[CACHE BUMP OK] turmas.updated_at atualizado para {turma_id} ({now_iso})")
    except Exception as exc:
        print(f"[AVISO] Não foi possível atualizar turmas.updated_at: {exc}", file=sys.stderr)

    try:
        parsed = json.loads(raw_bytes.decode("utf-8"))
        tname = parsed.get("metadata", {}).get("turma") or turma_id
        discs = parsed.get("disciplinas") or []
        alunos_list = parsed.get("alunos") or []
        disc_courses: dict[tuple[str, str], set[str]] = {}
        disc_entries: dict[tuple[str, str], list[dict]] = {}
        grupo_deltas: dict[tuple[int, str], dict[int, float]] = {}

        def _sem_ord(sem_str: str, fallback_ord: int = 0) -> int:
            if fallback_ord:
                return int(fallback_ord)
            m = re.match(r"^(\d+)\.(\d+)$", str(sem_str or "").strip())
            if m:
                return int(m.group(1)) * 2 - (1 if int(m.group(2)) == 1 else 0)
            return 0

        for al in alunos_list:
            c_name = str(al.get("curso") or "").strip()
            al_num = int(al.get("numero") or 0)
            for ad in (al.get("disciplinas") or []):
                sem_ad = str(ad.get("semestre") or "")
                cod_ad = str(ad.get("codigo") or "")
                k = (sem_ad, cod_ad)
                if c_name:
                    disc_courses.setdefault(k, set()).add(c_name)
                disc_entries.setdefault(k, []).append(ad)
                if not ad.get("militar") and ad.get("delta") is not None and al_num:
                    g_eq = str(ad.get("grupoEquivalente") or ad.get("nome") or "").strip()
                    ord_ad = _sem_ord(sem_ad, ad.get("semestreOrdem") or 0)
                    if g_eq and ord_ad > 0:
                        grupo_deltas.setdefault((ord_ad, g_eq), {})[al_num] = float(ad["delta"])

        def _pearson_corr(m1: dict[int, float], m2: dict[int, float]) -> tuple[float | None, int]:
            common = [k for k in m1 if k in m2]
            n_common = len(common)
            if n_common < 8:
                return None, n_common
            x = [m1[k] for k in common]
            y = [m2[k] for k in common]
            mx = sum(x) / n_common
            my = sum(y) / n_common
            sx = sum((xi - mx) ** 2 for xi in x)
            sy = sum((yi - my) ** 2 for yi in y)
            den = math.sqrt(sx * sy)
            if den <= 1e-12:
                return None, n_common
            num = sum((xi - mx) * (yi - my) for xi, yi in zip(x, y))
            return num / den, n_common

        if discs:
            stat_rows = []
            for d in discs:
                sem_s = str(d.get("semestre") or "")
                cod_s = str(d.get("codigo") or "")
                if not sem_s or not cod_s:
                    continue
                cs = sorted(disc_courses.get((sem_s, cod_s), set()))
                if d.get("militar"):
                    c_lbl = "Militar"
                elif len(cs) == 1:
                    c_lbl = cs[0]
                elif 2 <= len(cs) <= 4:
                    c_lbl = ", ".join(cs)
                elif len(cs) > 4:
                    c_lbl = "Básico / Comum"
                else:
                    c_lbl = str(d.get("ciclo") or "Básico")

                entries = disc_entries.get((sem_s, cod_s), [])
                total_e = len(entries)
                closed_e = [e for e in entries if not e.get("isParcial") and e.get("notaEfetiva") is not None]
                taxa_aprov_direta = None
                if len(closed_e) > 0 and len(closed_e) >= math.ceil(total_e * 0.5):
                    direct_ok = sum(
                        1 for e in closed_e
                        if e.get("erp") is None
                        and e.get("ero") is None
                        and str(e.get("situacao") or "") not in ("Reprovado", "Exame")
                        and float(e["notaEfetiva"]) >= 5.0
                    )
                    taxa_aprov_direta = round((direct_ok / len(closed_e)) * 100.0, 1)

                correlacoes: list[dict] = []
                g_cur = str(d.get("grupoEquivalente") or d.get("nome") or "").strip()
                cur_ord = _sem_ord(sem_s, d.get("semestreOrdem") or 0)
                if not d.get("militar") and g_cur and cur_ord > 1:
                    cur_deltas = grupo_deltas.get((cur_ord, g_cur), {})
                    if len(cur_deltas) >= 8:
                        best_by_prev_group: dict[str, tuple[float, int]] = {}
                        for (prev_ord, prev_grp), prev_deltas in grupo_deltas.items():
                            if prev_ord >= cur_ord or prev_grp == g_cur:
                                continue
                            r_val, n_c = _pearson_corr(cur_deltas, prev_deltas)
                            if r_val is not None and r_val >= 0.35:
                                prev_best = best_by_prev_group.get(prev_grp)
                                if not prev_best or r_val > prev_best[0]:
                                    best_by_prev_group[prev_grp] = (r_val, n_c)
                        correlacoes = [
                            {"nome": prev_grp, "r": round(rv, 2), "n": nc}
                            for prev_grp, (rv, nc) in sorted(best_by_prev_group.items(), key=lambda item: item[1][0], reverse=True)[:3]
                        ]

                stat_rows.append({
                    "turma_id": turma_id,
                    "turma_nome": tname,
                    "semestre": sem_s,
                    "codigo": cod_s,
                    "nome": str(d.get("nome") or ""),
                    "grupo_equivalente": str(d.get("grupoEquivalente") or d.get("nome") or ""),
                    "curso_label": c_lbl,
                    "militar": bool(d.get("militar")),
                    "is_parcial": bool(d.get("isParcial")),
                    "qtd_alunos": int(d.get("qtdAlunos") or 0),
                    "media": d.get("media"),
                    "desvio_padrao": d.get("desvioPadrao"),
                    "menor_nota": d.get("menorNota"),
                    "maior_nota": d.get("maiorNota"),
                    "taxa_aprovacao_direta": taxa_aprov_direta,
                    "correlacoes": correlacoes,
                    "updated_at": now_iso,
                })
            if stat_rows:
                drop_cols: set[str] = set()
                for _attempt in range(4):
                    try:
                        payload_rows = (
                            [{k: v for k, v in r.items() if k not in drop_cols} for r in stat_rows]
                            if drop_cols else stat_rows
                        )
                        sb_request(base_url, service_key, "POST", "/rest/v1/turma_disciplina_stats?on_conflict=turma_id,semestre,codigo", payload_rows)
                        break
                    except Exception as exc_col:
                        err_s = str(exc_col)
                        newly_missing = [col for col in ("taxa_aprovacao_direta", "correlacoes", "curso_label") if col in err_s and col not in drop_cols]
                        if newly_missing:
                            drop_cols.update(newly_missing)
                        else:
                            raise
                print(f"[STATS OK] {len(stat_rows)} matérias publicadas em turma_disciplina_stats ({tname})")
    except Exception as exc:
        print(f"[AVISO] Estatísticas cross-turma não enviadas (rode o SQL atualizado se ainda não criou turma_disciplina_stats): {exc}", file=sys.stderr)


def cmd_preview(args: argparse.Namespace) -> None:
    alunos = load_alunos(Path(args.file), Path(args.csv) if args.csv else None, turma_id=args.turma)
    seen = set()
    rows = []
    use_legacy = bool(getattr(args, "legacy_password", False))
    for a in alunos:
        creds = build_default_credentials(a["nome"], args.turma, legacy_password=use_legacy)
        if creds["email"] in seen:
            base = re.sub(r"\s+(\d+)$", f" {a['numero']} \\1", creds["username"])
            under = base.replace(" ", "_")
            creds = {
                "username": base,
                "email": f"{under.lower()}@ime.local",
                "password": f"senha_{under}" if use_legacy else generate_strong_temp_password(12),
            }
        seen.add(creds["email"])
        rows.append((a["numero"], a["nome"], creds["username"], creds["password"], creds["email"]))

    print(f"Prévia de {len(rows)} credenciais para {args.turma}:")
    for r in rows[:20]:
        print(f"  Nº {r[0]} | {r[1]:<22} -> Login: {r[2]:<22} | Senha temp: {r[3]}")
    if len(rows) > 20:
        print(f"  ... (+{len(rows) - 20} alunos)")

    if args.out_csv:
        with Path(args.out_csv).open("w", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow(["Matricula", "NomeDataset", "Login", "SenhaTemporaria", "EmailInterno"])
            w.writerows(rows)
        print(f"Exportado em {args.out_csv} (NÃO suba este arquivo para o GitHub!).")


def cmd_provision(args: argparse.Namespace) -> None:
    url, key = require_env()
    alunos = load_alunos(Path(args.file), Path(args.csv) if args.csv else None, turma_id=args.turma)
    existing = sb_request(url, key, "GET", f"/rest/v1/user_roles?select=user_id,email,aluno_numero&turma_id=eq.{urllib.parse.quote(args.turma)}")
    by_num = {int(r["aluno_numero"]): r["user_id"] for r in existing if r.get("aluno_numero") is not None}
    used_emails = {str(r["email"]).lower() for r in existing if r.get("email")}
    use_legacy = bool(getattr(args, "legacy_password", False))

    created = 0
    skipped = 0
    created_rows = []
    for a in alunos:
        if a["numero"] in by_num:
            skipped += 1
            continue
        creds = build_default_credentials(a["nome"], args.turma, legacy_password=use_legacy)
        if creds["email"] in used_emails:
            base = re.sub(r"\s+(\d+)$", f" {a['numero']} \\1", creds["username"])
            under = base.replace(" ", "_")
            creds = {
                "username": base,
                "email": f"{under.lower()}@ime.local",
                "password": f"senha_{under}" if use_legacy else generate_strong_temp_password(12),
            }

        try:
            u = sb_request(url, key, "POST", "/auth/v1/admin/users", {
                "email": creds["email"],
                "password": creds["password"],
                "email_confirm": True,
                "user_metadata": {"username": creds["username"], "turma_id": args.turma, "aluno_numero": a["numero"]},
            })
            uid = u["id"]
            sb_request(url, key, "POST", "/rest/v1/user_roles?on_conflict=user_id", {
                "user_id": uid,
                "email": creds["email"],
                "username": creds["username"],
                "role": "viewer",
                "turma_id": args.turma,
                "aluno_numero": a["numero"],
                "must_change_password": True,
            })
            used_emails.add(creds["email"])
            created += 1
            created_rows.append((a["numero"], a["nome"], creds["username"], creds["password"], creds["email"]))
            print(f"[OK] {creds['username']} (senha temp: {creds['password']})")
        except Exception as exc:
            skipped += 1
            print(f"[SKIP] Nº {a['numero']} {a['nome']}: {exc}", file=sys.stderr)

    print(f"Concluído: {created} criado(s), {skipped} ignorado(s).")
    if getattr(args, "out_csv", None) and created_rows:
        with Path(args.out_csv).open("w", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow(["Matricula", "NomeDataset", "Login", "SenhaTemporaria", "EmailInterno"])
            w.writerows(created_rows)
        print(f"Credenciais criadas salvas em {args.out_csv} (NÃO suba este arquivo para o GitHub!).")
    sync_student_profiles(url, key, args.turma, alunos)
    if Path(args.file).suffix.lower() in {".json", ".js"}:
        upload_turma_dataset_to_storage(url, key, args.turma, Path(args.file))


def cmd_sync_profiles(args: argparse.Namespace) -> None:
    url, key = require_env()
    alunos = load_alunos(
        Path(args.file),
        Path(args.csv) if args.csv else None,
        turma_id=args.turma,
    )
    sync_student_profiles(url, key, args.turma, alunos)


def cmd_publish(args: argparse.Namespace) -> None:
    url, key = require_env()
    upload_turma_dataset_to_storage(url, key, args.turma, Path(args.file))


def cmd_set_visibility(args: argparse.Namespace) -> None:
    url, key = require_env()
    is_public = bool(args.public)
    now_iso = datetime.now(timezone.utc).isoformat()
    body = {
        "perfil_publico": is_public,
        "consentimento_em": now_iso if is_public else None,
        "updated_at": now_iso,
    }
    res = sb_request(
        url,
        key,
        "PATCH",
        f"/rest/v1/student_profiles?turma_id=eq.{urllib.parse.quote(args.turma)}",
        body,
    )
    cnt = len(res) if isinstance(res, list) else 0
    mode_lbl = "PÚBLICOS (visíveis)" if is_public else "ANÔNIMOS (ocultos)"
    print(f"[VISIBILIDADE OK] {cnt} perfis de {args.turma} marcados como {mode_lbl}.")


def cmd_publish_avatars(args: argparse.Namespace) -> None:
    url, key = require_env()
    folder = Path(args.folder)
    files = sorted(folder.glob("*.webp"))
    if not files:
        print(f"Nenhuma foto .webp em {folder}", file=sys.stderr)
        sys.exit(1)
    now_iso = datetime.now(timezone.utc).isoformat()
    ok = 0
    for f in files:
        num = int(f.stem)
        obj_path = f"avatars/{args.turma}/{num}.webp"
        req = urllib.request.Request(
            f"{url.rstrip('/')}/storage/v1/object/ime-private/{obj_path}",
            data=f.read_bytes(),
            headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "image/webp", "x-upsert": "true"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                resp.read()
            sb_request(url, key, "POST", "/rest/v1/student_avatars?on_conflict=turma_id,aluno_numero", {
                "turma_id": args.turma,
                "aluno_numero": num,
                "storage_path": obj_path,
                "updated_at": now_iso,
            })
            ok += 1
        except Exception as exc:
            print(f"[ERRO] {f.name}: {exc}", file=sys.stderr)
    print(f"Fotos publicadas: {ok}/{len(files)} em {args.turma}")


def cmd_reset(args: argparse.Namespace) -> None:
    url, key = require_env()
    email = normalize_login_to_email(args.login)
    rows = sb_request(url, key, "GET", f"/rest/v1/user_roles?select=user_id,email,username&email=eq.{urllib.parse.quote(email)}")
    if not rows:
        print(f"Usuário não encontrado para login '{args.login}' ({email}).", file=sys.stderr)
        sys.exit(1)

    target = rows[0]
    uid = target["user_id"]
    if args.password:
        next_pw = args.password
    elif getattr(args, "legacy_password", False):
        uname = target.get("username") or args.login
        under = re.sub(r"\s+", "_", strip_accents(uname).strip())
        next_pw = f"senha_{under}"
    else:
        next_pw = generate_strong_temp_password(12)

    sb_request(url, key, "PUT", f"/auth/v1/admin/users/{uid}", {"password": next_pw})
    sb_request(url, key, "PATCH", f"/rest/v1/user_roles?user_id=eq.{uid}", {"must_change_password": True})
    print(f"Senha redefinida para {target.get('username') or email}: {next_pw} (troca obrigatória no próximo login).")


def main() -> None:
    p = argparse.ArgumentParser(description="Gerenciar contas de alunos no Supabase")
    sub = p.add_subparsers(dest="cmd", required=True)

    p_prev = sub.add_parser("preview", help="Ver logins e senhas temporárias gerados localmente")
    p_prev.add_argument("--turma", required=True, help="Ex: turma_28")
    p_prev.add_argument("--file", required=True, help="Caminho para data.json ou data.js")
    p_prev.add_argument("--csv", help="CSV opcional (Matricula,NomeCompleto)")
    p_prev.add_argument("--out-csv", help="Salvar prévia em CSV local")
    p_prev.add_argument("--legacy-password", action="store_true", help="Usar padrão legado senha_Nome_Turma (não recomendado)")
    p_prev.set_defaults(func=cmd_preview)

    p_prov = sub.add_parser("provision", help="Criar contas reais no Supabase Auth + user_roles e publicar dataset no Storage")
    p_prov.add_argument("--turma", required=True, help="Ex: turma_28")
    p_prov.add_argument("--file", required=True, help="Caminho para data.json ou data.js")
    p_prov.add_argument("--csv", help="CSV opcional (Matricula,NomeCompleto)")
    p_prov.add_argument("--out-csv", help="Salvar credenciais criadas em CSV local (gitignored)")
    p_prov.add_argument("--legacy-password", action="store_true", help="Usar padrão legado senha_Nome_Turma (não recomendado)")
    p_prov.set_defaults(func=cmd_provision)

    p_sync = sub.add_parser("sync-profiles", help="Sincronizar nomes reais na tabela student_profiles (protegida por RLS)")
    p_sync.add_argument("--turma", required=True, help="Ex: turma_28")
    p_sync.add_argument("--file", required=True, help="Caminho para data.js, data.json ou turma_XX_alunos.txt")
    p_sync.add_argument("--csv", help="CSV opcional (Matricula,NomeCompleto)")
    p_sync.set_defaults(func=cmd_sync_profiles)

    p_pub = sub.add_parser("publish", help="Publicar data.json (.gz) anonimizado da turma no Storage e atualizar cache")
    p_pub.add_argument("--turma", required=True, help="Ex: turma_29")
    p_pub.add_argument("--file", required=True, help="Caminho para data.json")
    p_pub.set_defaults(func=cmd_publish)

    p_vis = sub.add_parser("set-visibility", help="Marcar todos os perfis de uma turma como públicos ou anônimos em student_profiles")
    p_vis.add_argument("--turma", required=True, help="Ex: turma_28")
    vis_grp = p_vis.add_mutually_exclusive_group(required=True)
    vis_grp.add_argument("--public", action="store_true", help="Liberar visibilidade (perfil_publico = true) para todos na turma")
    vis_grp.add_argument("--private", action="store_true", help="Restringir visibilidade (perfil_publico = false) para todos na turma")
    p_vis.set_defaults(func=cmd_set_visibility)

    p_av = sub.add_parser("publish-avatars", help="Enviar fotos .webp (<numero>.webp) de uma pasta para o Storage")
    p_av.add_argument("--turma", required=True, help="Ex: turma_28")
    p_av.add_argument("--folder", required=True, help="Pasta com arquivos <matricula>.webp")
    p_av.set_defaults(func=cmd_publish_avatars)

    p_res = sub.add_parser("reset", help="Resetar senha de um aluno (gera senha temporária forte aleatória)")
    p_res.add_argument("--login", required=True, help='Login (ex: "Aluno 28" ou "Discente 29") ou e-mail')
    p_res.add_argument("--password", help="Senha temporária opcional (se omitida, gera senha aleatória forte)")
    p_res.add_argument("--legacy-password", action="store_true", help="Usar padrão legado senha_Nome_Turma (não recomendado)")
    p_res.set_defaults(func=cmd_reset)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
