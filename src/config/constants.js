export const DEFAULT_CURSOS_IME = [
  'Computação',
  'Mecânica de Automóveis',
  'Química',
  'Elétrica',
  'Materiais',
  'Cartografia',
  'Mecânica de Armamento',
  'Fortificação e Construção',
  'Eletrônica',
  'Comunicações',
];

export const COURSE_COLORS = {
  'Computação': '#3b82f6',
  'Fortificação e Construção': '#f59e0b',
  'Cartografia': '#10b981',
  'Eletrônica': '#a855f7',
  'Química': '#ec4899',
  'Comunicações': '#0ea5e9',
  'Mecânica de Armamento': '#ef4444',
  'Mecânica de Automóveis': '#f97316',
  'Elétrica': '#eab308',
  'Materiais': '#14b8a6',
  'Ciclo Básico': '#38bdf8',
};

export const COURSE_SHORT_LABELS = {
  'Fortificação e Construção': 'Fort. e Constr.',
  'Mecânica de Armamento': 'Mec. Armam.',
  'Mecânica de Automóveis': 'Mec. Autom.',
  'Comunicações': 'Comunic.',
  'Computação': 'Computação',
  'Eletrônica': 'Eletrônica',
  'Cartografia': 'Cartografia',
  'Química': 'Química',
  'Elétrica': 'Elétrica',
  'Materiais': 'Materiais',
  'Ciclo Básico': 'Básico',
};

export const COURSE_CLASS_MAP = {
  'Computação': 'badge-computacao',
  'Fortificação e Construção': 'badge-fortificacao',
  'Cartografia': 'badge-cartografia',
  'Eletrônica': 'badge-eletronica',
  'Química': 'badge-quimica',
  'Comunicações': 'badge-comunicacoes',
  'Mecânica de Armamento': 'badge-armamento',
  'Mecânica de Automóveis': 'badge-automoveis',
  'Elétrica': 'badge-eletrica',
  'Materiais': 'badge-materiais',
  'Ciclo Básico': 'badge-comunicacoes',
};

export const SE_GROUPS = {
  SE3: {
    curso: 'SE3 (Eletrônica, Elétrica, Com.)',
    short: 'SE3',
    cursos: ['Eletrônica', 'Elétrica', 'Comunicações'],
    color: '#a855f7',
  },
  SE4: {
    curso: 'SE4 (Mec. Armamento e Auto.)',
    short: 'SE4',
    cursos: ['Mecânica de Armamento', 'Mecânica de Automóveis'],
    color: '#ef4444',
  },
};

export const COURSE_TO_SE = {
  'Eletrônica': 'SE3',
  'Elétrica': 'SE3',
  'Comunicações': 'SE3',
  'Mecânica de Armamento': 'SE4',
  'Mecânica de Automóveis': 'SE4',
};

export const EDUCA_COURSE_MAP = {
  COMP: 'Computação',
  FC: 'Fortificação e Construção',
  CARTO: 'Cartografia',
  ELO: 'Eletrônica',
  QUI: 'Química',
  COM: 'Comunicações',
  'MEC ARM': 'Mecânica de Armamento',
  'MEC AUTO': 'Mecânica de Automóveis',
  ELE: 'Elétrica',
  MAT: 'Materiais',
};

export const EQUIV_GROUPS = {
  '01060': 'ÁLGEBRA LINEAR I', '01580': 'ÁLGEBRA LINEAR I', '01582': 'ÁLGEBRA LINEAR I',
  '01063': 'ÁLGEBRA LINEAR II', '01581': 'ÁLGEBRA LINEAR II', '01583': 'ÁLGEBRA LINEAR II',
  '01069': 'CÁLCULO III', '01075': 'CÁLCULO III',
  '01073': 'CÁLCULO IV', '01079': 'CÁLCULO IV',
  '01068': 'FÍSICA III', '01074': 'FÍSICA III',
  '01072': 'FÍSICA IV', '01078': 'FÍSICA IV',
  '01066': 'MECÂNICA I', '01076': 'MECÂNICA I',
  '01071': 'MECÂNICA II', '01080': 'MECÂNICA II',
  '05020': 'QUÍMICA I', '05085': 'QUÍMICA I', '05087': 'QUÍMICA I',
  '05021': 'QUÍMICA II', '05086': 'QUÍMICA II', '05088': 'QUÍMICA II',
  '09038': 'INTRODUÇÃO À COMPUTAÇÃO', '09039': 'INTRODUÇÃO À COMPUTAÇÃO',
  '01064': 'DESENHO TÉCNICO BÁSICO', '01013': 'DESENHO TÉCNICO BÁSICO',
  '03267': 'ELETRICIDADE TÉCNICA', '03268': 'ELETRICIDADE TÉCNICA',
  '01093': 'CÁLCULO NUMÉRICO', '01094': 'CÁLCULO NUMÉRICO',
  '08003': 'INTRODUÇÃO À CIÊNCIA DOS MATERIAIS', '08004': 'INTRODUÇÃO À CIÊNCIA DOS MATERIAIS',
  '02006': 'RESISTÊNCIA DOS MATERIAIS', '02002': 'RESISTÊNCIA DOS MATERIAIS',
};

export const ACADEMIC_TRACKS = [
  {
    id: 'calculo',
    label: 'Cálculo & Análise',
    icon: 'sigma',
    color: 'text-blue-400',
    keywords: ['CALCULO', 'EQUACOES DIFERENCIAIS', 'MATEMATICA APLICADA', 'ANALISE NUMERICA'],
  },
  {
    id: 'algebra_prob',
    label: 'Álgebra & Probabilidade',
    icon: 'percent',
    color: 'text-indigo-400',
    keywords: ['ALGEBRA LINEAR', 'PROBABILIDADE', 'ESTATISTICA', 'MODELOS PROBABILISTICOS', 'AJUSTAMENTO', 'MATEMATICA DISCRETA', 'LOGICA MATEMATICA'],
  },
  {
    id: 'fisica_ondas',
    label: 'Física, Ondas & Eletromag',
    icon: 'waves',
    color: 'text-cyan-400',
    keywords: ['FISICA', 'ELETROMAGNETISMO', 'ONDAS', 'COMUNICACOES', 'TELECOMUNICACOES', 'SENSORIAMENTO OPTICO', 'OPTOELETRONIC', 'FENOMENOS DE TRANSPORTE', 'FENOMENO DOS TRANSPORTES', 'TERMODINAMICA'],
  },
  {
    id: 'sinais_controle',
    label: 'Sinais, Controle & Sistemas',
    icon: 'activity',
    color: 'text-amber-400',
    keywords: ['SINAIS E SISTEMAS', 'MODELAGEM E ANALISE DE SISTEMAS', 'CONTROLE', 'SISTEMAS DINAMICOS', 'PROCESSAMENTO DIGITAL'],
  },
  {
    id: 'circuitos_elo',
    label: 'Circuitos & Eletrônica',
    icon: 'cpu',
    color: 'text-emerald-400',
    keywords: ['ELETRICIDADE TECNICA', 'CIRCUITOS', 'ELETRONICA', 'SISTEMAS DIGITAIS', 'CONVERSAO ELETROMECANICA', 'MEDIDAS ELETRICAS', 'COMPONENTES ELETRICOS', 'SISTEMAS ELETRICOS'],
  },
  {
    id: 'computacao',
    label: 'Computação & Programação',
    icon: 'terminal',
    color: 'text-teal-400',
    keywords: ['COMPUTACAO', 'PROGRAMACAO', 'ESTRUTURA DE DADOS', 'REDES DE COMPUTADORES', 'BANCO DE DADOS', 'SISTEMAS OPERACIONAIS', 'ARQUITETURA', 'ORGANIZACAO DE COMPUTADORES', 'INTELIGENCIA ARTIFICIAL', 'ANALISE E PROJETO DE SISTEMAS', 'CIENCIA DE DADOS', 'IMAGEM DIGITAL'],
  },
  {
    id: 'mecanica_estruturas',
    label: 'Mecânica & Estruturas',
    icon: 'cog',
    color: 'text-orange-400',
    keywords: ['MECANICA', 'RESISTENCIA DOS MATERIAIS', 'DINAMICA', 'TEORIA DAS ESTRUTURAS', 'CONCRETO', 'ELEMENTOS DE MAQUINAS', 'TEORIA DE MECANISMOS', 'MAQUINAS DE FLUXO', 'HIDRAULICA', 'HIDROLOGIA', 'SOLOS', 'TECNOLOGIA MECANICA', 'ARMAMENTO', 'AUTOMOTIVOS', 'METROLOGIA'],
  },
  {
    id: 'quimica_materiais',
    label: 'Química & Materiais',
    icon: 'flask-conical',
    color: 'text-purple-400',
    keywords: ['QUIMICA', 'MATERIAIS', 'EXPLOSIVOS', 'PROPELENTES', 'MICROESTRUTURAL', 'SANEAMENTO', 'GEOLOGIA'],
  },
  {
    id: 'desenho_carto',
    label: 'Desenho & Cartografia',
    icon: 'map',
    color: 'text-pink-400',
    keywords: ['DESENHO', 'TOPOGRAFIA', 'GEODESIA', 'CARTOGRAFICA', 'GEOPROCESSAMENTO', 'ASTRONOMIA', 'POSICIONAMENTOS'],
  },
];

export const COURSE_AFFINITY_TRACKS = {
  'Computação': ['computacao', 'algebra_prob', 'calculo'],
  'Eletrônica': ['circuitos_elo', 'fisica_ondas', 'sinais_controle', 'calculo'],
  'Elétrica': ['circuitos_elo', 'fisica_ondas', 'calculo'],
  'Comunicações': ['fisica_ondas', 'sinais_controle', 'algebra_prob', 'circuitos_elo'],
  'Fortificação e Construção': ['mecanica_estruturas', 'calculo', 'desenho_carto'],
  'Mecânica de Armamento': ['mecanica_estruturas', 'fisica_ondas', 'quimica_materiais'],
  'Mecânica de Automóveis': ['mecanica_estruturas', 'fisica_ondas', 'calculo'],
  'Química': ['quimica_materiais', 'fisica_ondas', 'calculo'],
  'Cartografia': ['desenho_carto', 'algebra_prob', 'calculo', 'computacao'],
  'Materiais': ['quimica_materiais', 'mecanica_estruturas', 'fisica_ondas'],
};

export const UPPER_YEAR_CURRICULUM_PREVIEW = {
  'Computação': {
    '4.1': ['Compiladores', 'Computação Gráfica', 'Engenharia de Software I', 'Redes de Computadores II', 'Sistemas Distribuídos'],
    '4.2': ['Engenharia de Software II', 'Aprendizado de Máquina', 'Segurança da Informação', 'Projeto de Graduação I'],
    '5.1': ['Projeto Final de Graduação', 'Tópicos Avançados em Computação', 'Otimização e Pesquisa Operacional'],
  },
  'Eletrônica': {
    '4.1': ['Controle Linear I', 'Processamento Digital de Sinais', 'Microcontroladores e Sistemas Embarcados', 'Eletrônica de Potência', 'Antenas e Propagação'],
    '4.2': ['Controle Linear II / Digital', 'Sistemas de Comunicação Digital', 'Instrumentação Eletrônica', 'Projeto de Graduação I'],
    '5.1': ['Projeto Final de Graduação', 'Compatibilidade Eletromagnética', 'Sistemas Embarcados Avançados'],
  },
  'Elétrica': {
    '4.1': ['Sistemas Elétricos de Potência I', 'Máquinas Elétricas II', 'Controle Linear I', 'Eletrônica de Potência', 'Proteção de Sistemas Elétricos'],
    '4.2': ['Sistemas Elétricos de Potência II', 'Subestações e Alta Tensão', 'Acionamentos Elétricos', 'Projeto de Graduação I'],
    '5.1': ['Projeto Final de Graduação', 'Qualidade de Energia', 'Planejamento Energético'],
  },
  'Comunicações': {
    '4.1': ['Antenas e Propagação', 'Comunicações Móveis e Sem Fio', 'Processamento Digital de Sinais', 'Redes de Telecomunicações', 'Comunicações Ópticas'],
    '4.2': ['Sistemas de Radar e Guerra Eletrônica', 'Comunicações por Satélite', 'Codificação e Teoria da Informação', 'Projeto de Graduação I'],
    '5.1': ['Projeto Final de Graduação', 'Segurança em Redes de Telecomunicações', 'Tópicos em Comunicações'],
  },
  'Fortificação e Construção': {
    '4.1': ['Estruturas Metálicas', 'Estruturas de Concreto Armado II', 'Mecânica dos Solos II / Fundações', 'Estradas e Transportes I', 'Instalações Prediais'],
    '4.2': ['Pontes e Grandes Estruturas', 'Obras de Terra e Contenções', 'Gerenciamento de Obras', 'Projeto de Graduação I'],
    '5.1': ['Projeto Final de Graduação', 'Infraestrutura Militar e Fortificações', 'Patologia das Construções'],
  },
  'Mecânica de Armamento': {
    '4.1': ['Balística Interna e Externa', 'Projeto de Armamento I', 'Vibrações Mecânicas', 'Controle de Sistemas Mecânicos', 'Metalurgia Aplicada ao Armamento'],
    '4.2': ['Balística Terminal', 'Projeto de Armamento II', 'Dinâmica de Mecanismos', 'Projeto de Graduação I'],
    '5.1': ['Projeto Final de Graduação', 'Sistemas de Armas Guiadas', 'Ensaios de Armamento'],
  },
  'Mecânica de Automóveis': {
    '4.1': ['Motores de Combustão Interna', 'Dinâmica Veicular', 'Sistemas de Transmissão e Suspensão', 'Vibrações Mecânicas', 'Termodinâmica dos Motores'],
    '4.2': ['Projeto Automotivo / Blindados', 'Controle e Eletrônica Embarcada Veicular', 'Manufatura Automotiva', 'Projeto de Graduação I'],
    '5.1': ['Projeto Final de Graduação', 'Veículos Híbridos e Propulsão', 'Ensaios Veiculares'],
  },
  'Química': {
    '4.1': ['Operações Unitárias I', 'Cinética Química e Reatores', 'Termodinâmica Química Avançada', 'Química de Explosivos e Propelentes', 'Controle de Processos'],
    '4.2': ['Operações Unitárias II', 'Projeto de Processos Químicos', 'Análise Instrumental', 'Projeto de Graduação I'],
    '5.1': ['Projeto Final de Graduação', 'Segurança de Processos Químicos', 'Defesa Química e Materiais Energéticos'],
  },
  'Cartografia': {
    '4.1': ['Fotogrametria Digital', 'Sensoriamento Remoto Avançado', 'Geodésia Física e Espacial', 'Sistemas de Informação Geográfica (SIG)', 'Cartografia Temática'],
    '4.2': ['Ajustamento de Observações II', 'Processamento de Imagens de Satélite', 'Hidrografia e Batimetria', 'Projeto de Graduação I'],
    '5.1': ['Projeto Final de Graduação', 'Geointeligência e Navegação', 'Infraestrutura de Dados Espaciais'],
  },
  'Materiais': {
    '4.1': ['Metalurgia Física e Tratamentos Térmicos', 'Materiais Cerâmicos', 'Materiais Poliméricos e Compósitos', 'Corrosão e Proteção de Superfícies', 'Seleção de Materiais'],
    '4.2': ['Processamento de Materiais Avançados', 'Caracterização Microestrutural II', 'Materiais para Defesa e Blindagem', 'Projeto de Graduação I'],
    '5.1': ['Projeto Final de Graduação', 'Análise de Falhas', 'Nanomateriais'],
  },
};
