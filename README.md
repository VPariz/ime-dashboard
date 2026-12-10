# 🎓 Painel Acadêmico • Dashboard Analítico de Engenharia

> [!IMPORTANT]
> **Aviso de Privacidade (LGPD) e Isenção Institucional:**
> - **Repositório 100% Sintético:** Este repositório público contém **exclusivamente código-fonte e dados fictícios (`demo-data.js`)** para fins de portfólio open-source. Nenhum dado pessoal, nota real ou identificação de alunos é armazenado ou versionado aqui.
> - **Sem Vínculo Oficial:** Projeto estudantil independente de apoio acadêmico, sem afiliação, endosso ou vínculo oficial com qualquer instituição de ensino ou organização militar.
> - **Ambiente Restrito:** O uso em produção ocorre em instância privada protegida por autenticação, Row-Level Security (RLS), anonimização agregada por padrão e aceite automático de Termo de Uso.

Dashboard executivo moderno, responsivo e de alta performance desenvolvido para análise detalhada do desempenho acadêmico e militar dos alunos de graduação em Engenharia.

Projetado para rodar **100% no navegador** (Client-Side) via **GitHub Pages**, com camada privada opcional no **Supabase** (Auth + Postgres RLS + Storage privado).

---

## 🚀 Funcionalidades

- **Cálculo Ponderado (80/20)**:
  - $\text{CR Geral} = 0.80 \times \text{Graduação} + 0.20 \times \text{Militar}$ (para Ativa e Reserva).
  - Alunos **CG** são avaliados com $100\%$ de Graduação desacoplada.
- **10 Especialidades de Engenharia**:
  - Computação, Fortificação e Construção, Cartografia, Eletrônica, Química, Comunicações, Mecânica de Armamento, Mecânica de Automóveis, Elétrica e Materiais.
- **Filtros Globais em Tempo Real**:
  - Filtro por Especialidade, Vínculo (Ativa, Reserva, CG) e busca textual instantânea sem recarregar a página.
- **4 Cartões Executivos (KPIs)**:
  - CR Geral Médio, CR Graduação, CR Militar e contagem dinâmica de alunos selecionados.
- **Gráficos Interativos (Chart.js)**:
  - Média por Engenharia (barra horizontal ordenada).
  - Evolução Semestral (trajetória histórica por período).
  - Distribuição da Turma por Vínculo (donut).
  - Histograma de densidade de notas e faixas de rendimento.
- **Tabela Dinâmica de Alunos**:
  - Ordenação por qualquer coluna (clique no cabeçalho), busca instantânea, badges coloridos e paginação.
- **Ficha Individual do Aluno (Modal)**:
  - Histórico completo: CRs, posições relativas, gráfico de evolução pessoal comparado com a turma e curso, e todas as notas com indicador de Delta (+/- em relação à média da matéria).
- **Raio-X de Disciplinas**:
  - Top 10 matérias mais difíceis (menores médias) vs Top 10 maiores médias.
  - Tabela com média histórica, desvio padrão, taxa de aprovação direta e notas extremas.
- **Próximos Semestres & Radar por Área**:
  - Agrupamento por trilhas temáticas, correlações empíricas entre matérias e simulador de grade futura.
- **Comparador 1x1 (Head-to-Head)** e **Simulador Pessoal (Meu Painel)**:
  - Confronto direto entre dois alunos, controle pessoal de notas (com trava automática para notas oficiais), simulador de exame (ERP/ERO) e exportação CSV.

---

## 🛠️ Como Testar Localmente

Como a aplicação utiliza ES Modules nativos (`<script type="module">`), rode um servidor HTTP local leve na raiz do projeto:

```bash
cd ime-dashboard
python -m http.server 8000
# Acesse no navegador: http://localhost:8000
```

---

## 🌐 Como Publicar no GitHub Pages (Passo a Passo)

1. Crie um repositório no seu GitHub.
2. Envie os arquivos da pasta do projeto:

```bash
git init
git add .
git commit -m "feat: initial commit do painel acadêmico para GitHub Pages"
git branch -M main
git remote add origin https://github.com/<SEU_USUARIO>/<SEU_REPO>.git
git push -u origin main
```

3. **Ativar o GitHub Pages**:
   - Acesse **Settings -> Pages** no GitHub.
   - Em **Build and deployment -> Source**, selecione **Deploy from a branch** (`main` / `/ (root)`).

---

## 📁 Estrutura dos Arquivos

```text
ime-dashboard/
├── index.html                       # Interface, CSP/SRI, modais e layout responsivo
├── src/                             # ES Modules organizados por responsabilidade (main, tabs, charts, domain, services, ui)
├── tailwind.generated.css           # Tailwind CSS pré-compilado (zero unsafe-eval)
├── styles.css                       # Temas (Escuro, Claro, Militar, Ametista), glassmorphism e responsividade
├── demo-data.js                     # Base fictícia de demonstração (zero dados reais)
├── supabase-config.js               # Configuração pública do Supabase (URL + Anon Key)
├── supabase_schema.sql              # Schema Postgres, RLS, RPCs e políticas do Storage
├── supabase_migration_pending.sql   # Migração incremental idempotente
├── supabase/functions/admin-users/  # Edge Function administrativa (CORS restrito + CSPRNG + audit_logs)
├── manage_supabase_users.py         # Utilitário local para gestão de turmas e publicação
├── .gitignore                       # Ignora arquivos privados de dados, credenciais e node_modules
└── README.md                        # Documentação e guia de implantação
```
