/**
 * ==========================================================
 * Controle Semanal de Peso — API em Google Apps Script
 * ==========================================================
 * Cole este arquivo em: Planilha Google → Extensões → Apps Script.
 *
 * 1. Execute a função `configurar` uma vez (menu ▶ Executar).
 *    Ela cria as abas e o usuário "admin" com uma SENHA PROVISÓRIA
 *    (veja em "Registro de execução"). No primeiro acesso o sistema
 *    pede para trocar a senha.
 * 2. Implantar → Nova implantação → Tipo: App da Web
 *      Executar como: Eu
 *      Quem pode acessar: Qualquer pessoa
 * 3. Copie a URL (termina em /exec) e cole no sistema.
 *
 * Esqueceu a senha do admin? Execute `redefinirSenhaAdmin`.
 *
 * Sempre que alterar este código: Implantar → Gerenciar implantações
 * → editar (lápis) → Versão: "Nova versão" → Implantar.
 */

const ABAS = {
  pacientes: {
    nome: 'Pacientes',
    // Novas colunas sempre no FINAL da lista (a planilha existente é atualizada sozinha).
    colunas: ['id', 'nome', 'telefone', 'publico', 'dataInicio', 'pesoInicial', 'doseInicial',
              'pesoMeta', 'altura', 'observacoes', 'ativo', 'criadoEm', 'atualizadoEm',
              'cinturaInicial', 'abdomenInicial', 'quadrilInicial', 'bracoInicial', 'coxaInicial',
              'responsavelId',
              'consentimento', 'consentimentoData', 'consentimentoPor', 'linkToken', 'linkExpira'],
  },
  registros: {
    nome: 'Registros',
    colunas: ['id', 'pacienteId', 'data', 'peso', 'doseMg', 'observacao', 'criadoEm',
              'cintura', 'abdomen', 'quadril', 'braco', 'coxa',
              'efeitos', 'intensidade',
              'paSis', 'paDia', 'glicemia', 'hba1c', 'colesterol', 'triglicerides', 'origem'],
  },
  compras: {
    nome: 'Compras',
    colunas: ['id', 'pacienteId', 'data', 'frascos', 'mgPorFrasco', 'observacao', 'criadoEm'],
  },
  historico: {
    nome: 'Historico',
    colunas: ['id', 'quando', 'usuario', 'acao', 'alvo', 'detalhe'],
  },
  usuarios: {
    nome: 'Usuarios',
    colunas: ['id', 'usuario', 'nome', 'perfil', 'ativo', 'salt', 'hash', 'trocarSenha', 'criadoEm'],
  },
};

const COLUNAS_NUMERICAS = ['pesoInicial', 'doseInicial', 'pesoMeta', 'altura', 'peso', 'doseMg',
  'cinturaInicial', 'abdomenInicial', 'quadrilInicial', 'bracoInicial', 'coxaInicial',
  'cintura', 'abdomen', 'quadril', 'braco', 'coxa',
  'paSis', 'paDia', 'glicemia', 'hba1c', 'colesterol', 'triglicerides',
  'frascos', 'mgPorFrasco'];

const EFEITOS_VALIDOS = ['nausea', 'vomito', 'constipacao', 'diarreia', 'refluxo', 'dor_abdominal',
  'sem_apetite', 'fadiga', 'tontura', 'reacao_local', 'esquecida'];
const LINK_VALIDADE_DIAS = 120;
const LINK_MAX_ENVIOS_DIA = 6;
const SESSAO_SEGUNDOS = 6 * 60 * 60;   // 6 horas (máximo do CacheService)
const MAX_TENTATIVAS = 5;
const BLOQUEIO_SEGUNDOS = 15 * 60;
const ITERACOES_HASH = 300;

// ==========================================================
// Funções para executar manualmente no editor
// ==========================================================

/**
 * Execute UMA VEZ no editor: autoriza o acesso ao Drive, agenda o backup semanal
 * (toda segunda, por volta das 3h) e já cria o primeiro backup.
 */
function instalarBackup() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'backupSemanal'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('backupSemanal').timeBased().everyWeeks(1).onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(3).create();
  const r = fazerBackup_();
  Logger.log('Backup automático ativado (toda segunda, ~3h). Primeiro backup: ' + r.nome);
  Logger.log('Pasta: ' + r.pastaUrl);
}

/** Chamado pelo agendamento semanal. */
function backupSemanal() {
  fazerBackup_();
}

/** Executado uma vez por mim para autorizar o script (cria as abas, não cria usuários). */
function autorizar() {
  Object.keys(ABAS).forEach(function (k) { obterAba_(k); });
  PropertiesService.getScriptProperties().getKeys();
  CacheService.getScriptCache().get('teste');
  Logger.log('Autorizado! Pode fechar esta aba e voltar ao sistema.');
}

/** Execute uma vez: cria as abas e o administrador inicial. */
function configurar() {
  Object.keys(ABAS).forEach(function (k) { obterAba_(k); });
  if (ler_('usuarios').length) {
    Logger.log('As abas já existem e há usuários cadastrados. Nada a fazer.');
    return;
  }
  const senha = gerarSenha_();
  gravar_('usuarios', novoUsuario_({ usuario: 'admin', nome: 'Administrador', perfil: 'admin', senha: senha, trocarSenha: true }));
  Logger.log('Usuário: admin   |   Senha provisória: ' + senha);
  Logger.log('Guarde essa senha: no primeiro acesso o sistema vai pedir para trocá-la.');
}

/** Recuperação: gera nova senha provisória para o usuário "admin" (recria se não existir). */
function redefinirSenhaAdmin() {
  obterAba_('usuarios');
  const senha = gerarSenha_();
  const admin = ler_('usuarios').filter(function (u) { return u.usuario === 'admin'; })[0];
  if (admin) {
    const salt = gerarSalt_();
    admin.salt = salt;
    admin.hash = hash_(senha, salt);
    admin.ativo = 'true';
    admin.perfil = 'admin';
    admin.trocarSenha = 'true';
    gravar_('usuarios', admin);
  } else {
    gravar_('usuarios', novoUsuario_({ usuario: 'admin', nome: 'Administrador', perfil: 'admin', senha: senha, trocarSenha: true }));
  }
  CacheService.getScriptCache().remove('tent_admin');
  Logger.log('Usuário: admin   |   Nova senha provisória: ' + senha);
}

// ==========================================================
// Entrada HTTP
// ==========================================================
function doGet() {
  return resposta_({ ok: true, data: 'API do Controle de Peso ativa.' });
}

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const p = req.payload || {};

    if (req.action === 'ping') {
      return resposta_({ ok: true, data: { temUsuarios: ler_('usuarios').length > 0 } });
    }
    if (req.action === 'login') {
      return resposta_({ ok: true, data: login_(p.usuario, p.senha) });
    }
    if (req.action === 'setupInicial') {
      return resposta_({ ok: true, data: setupInicial_() });
    }
    // Link do paciente (sem login): só confirma o link e recebe envios — nunca devolve dados
    if (req.action === 'linkInfo') {
      return resposta_({ ok: true, data: linkInfo_(p.token) });
    }
    if (req.action === 'envioPaciente') {
      return resposta_({ ok: true, data: envioPaciente_(p.token, p.dados || {}) });
    }

    // Demais ações exigem sessão válida
    const ses = validarSessao_(req.sessao);
    if (!ses) return resposta_({ ok: false, code: 'AUTH', error: 'Sessão expirada. Entre novamente.' });

    if (req.action === 'logout') {
      CacheService.getScriptCache().remove('ses_' + req.sessao);
      return resposta_({ ok: true });
    }
    if (req.action === 'statusBackup') {
      exigirAdmin_(ses);
      return resposta_({ ok: true, data: statusBackup_() });
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      switch (req.action) {
        // ----- dados -----
        // Regra de acesso: admin vê tudo; equipe só os pacientes em que é responsável.
        case 'list':
          return resposta_({ ok: true, data: dadosVisiveis_(ses) });
        case 'upsertPaciente': {
          exigirId_(p);
          const r = salvarPaciente_(ses, p);
          registrar_(ses, r.novo ? 'Cadastrou paciente' : 'Editou paciente', p.nome, '');
          return resposta_({ ok: true, data: r });
        }
        case 'deletePaciente': {
          exigirId_(p);
          exigirDono_(ses, p.id);
          const nome = nomePaciente_(p.id);
          apagarOnde_('pacientes', function (o) { return String(o.id) === String(p.id); });
          apagarOnde_('registros', function (o) { return String(o.pacienteId) === String(p.id); });
          apagarOnde_('compras', function (o) { return String(o.pacienteId) === String(p.id); });
          registrar_(ses, 'Excluiu paciente', nome, 'com todas as pesagens e compras');
          return resposta_({ ok: true });
        }
        case 'upsertRegistro': {
          exigirId_(p);
          exigirDono_(ses, p.pacienteId);
          const antigo = ler_('registros').filter(function (r) { return String(r.id) === String(p.id); })[0];
          if (antigo) exigirDono_(ses, antigo.pacienteId);
          gravar_('registros', p);
          registrar_(ses, antigo ? 'Editou registro' : 'Registrou pesagem/medidas', nomePaciente_(p.pacienteId), resumoRegistro_(p));
          return resposta_({ ok: true, data: p.id });
        }
        case 'deleteRegistro': {
          exigirId_(p);
          const reg = ler_('registros').filter(function (r) { return String(r.id) === String(p.id); })[0];
          if (reg) exigirDono_(ses, reg.pacienteId);
          apagarOnde_('registros', function (o) { return String(o.id) === String(p.id); });
          if (reg) registrar_(ses, 'Excluiu registro', nomePaciente_(reg.pacienteId), resumoRegistro_(reg));
          return resposta_({ ok: true });
        }
        // ----- estoque: compras de frascos-ampola -----
        case 'upsertCompra': {
          exigirId_(p);
          exigirDono_(ses, p.pacienteId);
          const antiga = ler_('compras').filter(function (c) { return String(c.id) === String(p.id); })[0];
          if (antiga) exigirDono_(ses, antiga.pacienteId);
          const frascos = Number(p.frascos), mg = Number(p.mgPorFrasco);
          if (!(frascos >= 1 && frascos <= 100) || !(mg > 0 && mg <= 200)) throw new Error('Quantidade de frascos ou mg por frasco inválida.');
          gravar_('compras', p);
          registrar_(ses, antiga ? 'Editou compra' : 'Registrou compra', nomePaciente_(p.pacienteId),
            frascos + ' frasco(s) de ' + mg + ' mg em ' + String(p.data).split('-').reverse().join('/'));
          return resposta_({ ok: true, data: p.id });
        }
        case 'deleteCompra': {
          exigirId_(p);
          const compra = ler_('compras').filter(function (c) { return String(c.id) === String(p.id); })[0];
          if (compra) exigirDono_(ses, compra.pacienteId);
          apagarOnde_('compras', function (o) { return String(o.id) === String(p.id); });
          if (compra) registrar_(ses, 'Excluiu compra', nomePaciente_(compra.pacienteId), compra.frascos + ' frasco(s) de ' + compra.mgPorFrasco + ' mg');
          return resposta_({ ok: true });
        }
        case 'gerarLinkPaciente': {
          exigirId_(p);
          exigirDono_(ses, p.id);
          const r = definirLink_(p.id, true);
          registrar_(ses, 'Gerou link do paciente', nomePaciente_(p.id), 'válido até ' + r.linkExpira.split('-').reverse().join('/'));
          return resposta_({ ok: true, data: r });
        }
        case 'desativarLinkPaciente': {
          exigirId_(p);
          exigirDono_(ses, p.id);
          const r = definirLink_(p.id, false);
          registrar_(ses, 'Desativou link do paciente', nomePaciente_(p.id), '');
          return resposta_({ ok: true, data: r });
        }
        case 'importar': {
          const r = importar_(ses, p.pacientes || [], p.registros || [], p.compras || []);
          registrar_(ses, 'Importou dados do navegador', '', r.pacientes + ' paciente(s), ' + r.registros + ' registro(s)');
          return resposta_({ ok: true, data: r });
        }
        case 'replaceAll':
          exigirAdmin_(ses);
          substituir_('pacientes', p.pacientes || []);
          substituir_('registros', p.registros || []);
          substituir_('compras', p.compras || []);
          registrar_(ses, 'Restaurou backup', '', (p.pacientes || []).length + ' paciente(s)');
          return resposta_({ ok: true });

        // ----- conta -----
        case 'trocarSenha':
          trocarSenha_(ses, p.atual, p.nova);
          registrar_(ses, 'Trocou a própria senha', '', '');
          return resposta_({ ok: true });

        // ----- usuários (admin) -----
        case 'listUsuarios':
          exigirAdmin_(ses);
          return resposta_({ ok: true, data: ler_('usuarios').map(publico_) });
        case 'salvarUsuario': {
          exigirAdmin_(ses);
          const u = salvarUsuario_(ses, p);
          registrar_(ses, p.id ? 'Editou usuário' : 'Criou usuário', u.usuario, p.senha ? 'definiu senha provisória' : '');
          return resposta_({ ok: true, data: u });
        }
        case 'excluirUsuario': {
          exigirAdmin_(ses);
          if (String(p.id) === String(ses.id)) throw new Error('Você não pode excluir o próprio usuário.');
          const alvo = ler_('usuarios').filter(function (o) { return String(o.id) === String(p.id); })[0];
          apagarOnde_('usuarios', function (o) { return String(o.id) === String(p.id); });
          registrar_(ses, 'Excluiu usuário', alvo ? alvo.usuario : String(p.id), '');
          return resposta_({ ok: true });
        }

        // ----- histórico e backup (admin) -----
        case 'listHistorico':
          exigirAdmin_(ses);
          return resposta_({ ok: true, data: ler_('historico').slice(-150).reverse() });
        case 'backupAgora': {
          exigirAdmin_(ses);
          const b = fazerBackup_();
          registrar_(ses, 'Fez backup manual', '', b.nome);
          return resposta_({ ok: true, data: statusBackup_() });
        }

        default:
          return resposta_({ ok: false, error: 'Ação desconhecida: ' + req.action });
      }
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return resposta_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

// ==========================================================
// Autenticação
// ==========================================================

/**
 * Configuração inicial pela web (alternativa a executar `configurar` no editor).
 * Só funciona enquanto NÃO existe nenhum usuário: cria as abas e o "admin"
 * com senha provisória, que deve ser trocada no primeiro acesso.
 */
function setupInicial_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    Object.keys(ABAS).forEach(function (k) { obterAba_(k); });
    if (ler_('usuarios').length) throw new Error('A configuração inicial já foi feita.');
    const senha = gerarSenha_();
    gravar_('usuarios', novoUsuario_({ usuario: 'admin', nome: 'Administrador', perfil: 'admin', senha: senha, trocarSenha: true }));
    return { usuario: 'admin', senha: senha };
  } finally {
    lock.releaseLock();
  }
}
function login_(usuario, senha) {
  usuario = String(usuario || '').trim().toLowerCase();
  senha = String(senha || '');
  if (!usuario || !senha) throw new Error('Informe usuário e senha.');

  const cache = CacheService.getScriptCache();
  const chaveTent = 'tent_' + usuario;
  const tentativas = Number(cache.get(chaveTent) || 0);
  if (tentativas >= MAX_TENTATIVAS) throw new Error('Muitas tentativas incorretas. Aguarde 15 minutos.');

  const u = ler_('usuarios').filter(function (x) { return x.usuario === usuario; })[0];
  const valido = u && String(u.ativo) === 'true' && hash_(senha, u.salt) === u.hash;
  if (!valido) {
    cache.put(chaveTent, String(tentativas + 1), BLOQUEIO_SEGUNDOS);
    Utilities.sleep(600); // desacelera tentativas automáticas
    throw new Error('Usuário ou senha incorretos.');
  }
  cache.remove(chaveTent);
  registrar_(u, 'Entrou no sistema', '', '');

  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  cache.put('ses_' + token, JSON.stringify({ id: u.id }), SESSAO_SEGUNDOS);
  return { sessao: token, usuario: publico_(u) };
}

/** Retorna o usuário da sessão (e renova o prazo), ou null. */
function validarSessao_(token) {
  if (!token) return null;
  const cache = CacheService.getScriptCache();
  const bruto = cache.get('ses_' + token);
  if (!bruto) return null;
  const id = JSON.parse(bruto).id;
  const u = ler_('usuarios').filter(function (x) { return String(x.id) === String(id); })[0];
  if (!u || String(u.ativo) !== 'true') {
    cache.remove('ses_' + token);
    return null;
  }
  cache.put('ses_' + token, bruto, SESSAO_SEGUNDOS); // expiração deslizante
  return u;
}

function trocarSenha_(ses, atual, nova) {
  if (hash_(String(atual || ''), ses.salt) !== ses.hash) throw new Error('Senha atual incorreta.');
  validarSenha_(nova);
  if (atual === nova) throw new Error('A nova senha deve ser diferente da atual.');
  const salt = gerarSalt_();
  ses.salt = salt;
  ses.hash = hash_(nova, salt);
  ses.trocarSenha = 'false';
  gravar_('usuarios', ses);
}

function salvarUsuario_(ses, p) {
  const todos = ler_('usuarios');
  if (p.id) {
    const u = todos.filter(function (x) { return String(x.id) === String(p.id); })[0];
    if (!u) throw new Error('Usuário não encontrado.');
    u.nome = String(p.nome || u.nome).trim();
    const proprio = String(u.id) === String(ses.id);
    // Impede que o admin tire o próprio acesso
    u.perfil = proprio ? 'admin' : (p.perfil === 'admin' ? 'admin' : 'equipe');
    u.ativo = proprio ? 'true' : String(p.ativo !== false && p.ativo !== 'false');
    if (p.senha) {
      validarSenha_(p.senha);
      u.salt = gerarSalt_();
      u.hash = hash_(p.senha, u.salt);
      u.trocarSenha = proprio ? 'false' : 'true';
    }
    gravar_('usuarios', u);
    return publico_(u);
  }
  const login = String(p.usuario || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(login)) throw new Error('Usuário deve ter 3 a 30 caracteres: letras minúsculas, números, ponto, hífen ou sublinhado.');
  if (todos.some(function (x) { return x.usuario === login; })) throw new Error('Já existe um usuário "' + login + '".');
  validarSenha_(p.senha);
  const novo = novoUsuario_({ usuario: login, nome: p.nome || login, perfil: p.perfil, senha: p.senha, trocarSenha: true });
  gravar_('usuarios', novo);
  return publico_(novo);
}

function novoUsuario_(d) {
  const salt = gerarSalt_();
  return {
    id: Utilities.getUuid(),
    usuario: d.usuario,
    nome: String(d.nome || d.usuario).trim(),
    perfil: d.perfil === 'admin' ? 'admin' : 'equipe',
    ativo: 'true',
    salt: salt,
    hash: hash_(d.senha, salt),
    trocarSenha: String(!!d.trocarSenha),
    criadoEm: new Date().toISOString(),
  };
}

function publico_(u) {
  return {
    id: u.id, usuario: u.usuario, nome: u.nome, perfil: u.perfil,
    ativo: String(u.ativo) === 'true', trocarSenha: String(u.trocarSenha) === 'true', criadoEm: u.criadoEm,
  };
}

// ----- Visibilidade por responsável -----
function ehAdmin_(ses) {
  return ses.perfil === 'admin';
}

function dadosVisiveis_(ses) {
  const pacientes = ler_('pacientes');
  const registros = ler_('registros');
  const compras = ler_('compras');
  if (ehAdmin_(ses)) return { pacientes: pacientes, registros: registros, compras: compras };
  const meus = pacientes.filter(function (x) { return String(x.responsavelId) === String(ses.id); });
  const ids = {};
  meus.forEach(function (x) { ids[String(x.id)] = true; });
  const deles = function (r) { return ids[String(r.pacienteId)]; };
  return { pacientes: meus, registros: registros.filter(deles), compras: compras.filter(deles) };
}

function exigirDono_(ses, pacienteId) {
  if (ehAdmin_(ses)) return;
  const pac = ler_('pacientes').filter(function (x) { return String(x.id) === String(pacienteId); })[0];
  if (!pac || String(pac.responsavelId) !== String(ses.id)) throw new Error('Você não tem acesso a este paciente.');
}

/** Equipe: o paciente fica sempre com quem cadastrou. Admin: pode escolher/trocar o responsável. */
function salvarPaciente_(ses, p) {
  const existente = ler_('pacientes').filter(function (x) { return String(x.id) === String(p.id); })[0];
  if (existente && !ehAdmin_(ses) && String(existente.responsavelId) !== String(ses.id)) {
    throw new Error('Você não tem acesso a este paciente.');
  }
  if (ehAdmin_(ses) && p.responsavelId) {
    const existeUsuario = ler_('usuarios').some(function (u) { return String(u.id) === String(p.responsavelId); });
    if (!existeUsuario) throw new Error('Responsável não encontrado.');
  } else {
    p.responsavelId = existente ? existente.responsavelId : ses.id;
  }

  // Consentimento LGPD: data e responsável são definidos pelo servidor no momento em que é marcado
  if (String(p.consentimento) === 'true') {
    const jaTinha = existente && String(existente.consentimento) === 'true';
    p.consentimento = 'true';
    p.consentimentoData = jaTinha ? existente.consentimentoData : hojeIso_();
    p.consentimentoPor = jaTinha ? existente.consentimentoPor : (ses.nome || ses.usuario);
  } else {
    p.consentimento = 'false';
    p.consentimentoData = '';
    p.consentimentoPor = '';
  }
  // O link do paciente só muda pelas ações próprias (nunca pelo formulário)
  p.linkToken = existente ? existente.linkToken : '';
  p.linkExpira = existente ? existente.linkExpira : '';

  gravar_('pacientes', p);
  return {
    id: p.id, responsavelId: p.responsavelId, novo: !existente,
    consentimento: p.consentimento, consentimentoData: p.consentimentoData, consentimentoPor: p.consentimentoPor,
  };
}

function hojeIso_() {
  return Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
}

function somarDiasIso_(iso, dias) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

// ----- Link do paciente -----
function definirLink_(pacienteId, ativar) {
  const pac = ler_('pacientes').filter(function (x) { return String(x.id) === String(pacienteId); })[0];
  if (!pac) throw new Error('Paciente não encontrado.');
  pac.linkToken = ativar ? (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 32) : '';
  pac.linkExpira = ativar ? somarDiasIso_(hojeIso_(), LINK_VALIDADE_DIAS) : '';
  gravar_('pacientes', pac);
  return { linkToken: pac.linkToken, linkExpira: pac.linkExpira };
}

function pacientePorToken_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{32}$/.test(token)) return null;
  const pac = ler_('pacientes').filter(function (x) { return String(x.linkToken) === token; })[0];
  if (!pac || String(pac.ativo) === 'false') return null;
  if (!pac.linkExpira || String(pac.linkExpira) < hojeIso_()) return null;
  return pac;
}

/** Confirma o link. Devolve só o primeiro nome (para o paciente reconhecer) e a dose atual (para facilitar). */
function linkInfo_(token) {
  const pac = pacientePorToken_(token);
  if (!pac) return { valido: false };
  const regs = ler_('registros').filter(function (r) { return String(r.pacienteId) === String(pac.id) && r.doseMg !== null; });
  regs.sort(function (a, b) { return String(a.data).localeCompare(String(b.data)); });
  const dose = regs.length ? regs[regs.length - 1].doseMg : pac.doseInicial;
  return { valido: true, primeiroNome: String(pac.nome).trim().split(/\s+/)[0], dose: dose, expira: pac.linkExpira };
}

function envioPaciente_(token, d) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const pac = pacientePorToken_(token);
    if (!pac) throw new Error('Link inválido ou vencido. Peça um novo link à equipe.');

    const cache = CacheService.getScriptCache();
    const chave = 'env_' + token;
    const envios = Number(cache.get(chave) || 0);
    if (envios >= LINK_MAX_ENVIOS_DIA) throw new Error('Limite de envios de hoje atingido. Tente novamente amanhã.');

    const num = function (v, min, max, nome) {
      if (v === '' || v === null || v === undefined) return null;
      const n = Number(String(v).replace(',', '.'));
      if (isNaN(n) || n < min || n > max) throw new Error(nome + ' fora do intervalo esperado.');
      return Math.round(n * 10) / 10;
    };
    const peso = num(d.peso, 20, 400, 'Peso');
    const doseMg = num(d.doseMg, 0, 30, 'Dose');
    const cintura = num(d.cintura, 30, 250, 'Cintura');
    const efeitos = String(d.efeitos || '').split(',').map(function (s) { return s.trim(); })
      .filter(function (k, i, arr) { return EFEITOS_VALIDOS.indexOf(k) >= 0 && arr.indexOf(k) === i; }).join(',');
    const intensidade = efeitos && ['leve', 'moderado', 'intenso'].indexOf(d.intensidade) >= 0 ? d.intensidade : '';
    if (peso === null && cintura === null && !efeitos) throw new Error('Informe pelo menos o seu peso.');

    // Data: hoje ou até 7 dias atrás
    const hoje = hojeIso_();
    let data = /^\d{4}-\d{2}-\d{2}$/.test(String(d.data || '')) ? String(d.data) : hoje;
    if (data > hoje || data < somarDiasIso_(hoje, -7)) data = hoje;

    const reg = {
      id: Utilities.getUuid(), pacienteId: pac.id, data: data, peso: peso, doseMg: doseMg, cintura: cintura,
      efeitos: efeitos, intensidade: intensidade, observacao: String(d.observacao || '').slice(0, 500),
      origem: 'paciente', criadoEm: new Date().toISOString(),
    };
    gravar_('registros', reg);
    cache.put(chave, String(envios + 1), 21600);
    registrar_({ usuario: 'paciente (link)' }, 'Paciente enviou registro', pac.nome, resumoRegistro_(reg));
    return { recebido: true };
  } finally {
    lock.releaseLock();
  }
}

// ----- Histórico de alterações (quem fez o quê) -----
function registrar_(ses, acao, alvo, detalhe) {
  try {
    anexar_('historico', [{
      id: Utilities.getUuid(), quando: new Date().toISOString(),
      usuario: ses && ses.usuario ? ses.usuario : '', acao: acao, alvo: alvo || '', detalhe: detalhe || '',
    }]);
  } catch (e) { /* o histórico nunca deve impedir a operação principal */ }
}

function nomePaciente_(id) {
  const p = ler_('pacientes').filter(function (x) { return String(x.id) === String(id); })[0];
  return p ? p.nome : '';
}

function resumoRegistro_(r) {
  const partes = [];
  if (r.data) partes.push(String(r.data).split('-').reverse().join('/'));
  if (r.peso !== null && r.peso !== undefined && r.peso !== '') partes.push(r.peso + ' kg');
  if (r.doseMg !== null && r.doseMg !== undefined && r.doseMg !== '') partes.push(r.doseMg + ' mg');
  if (r.cintura !== null && r.cintura !== undefined && r.cintura !== '') partes.push('cintura ' + r.cintura + ' cm');
  if (r.efeitos) partes.push('efeitos: ' + r.efeitos);
  return partes.join(' · ');
}

// ----- Backup no Google Drive -----
const PASTA_BACKUP = 'Controle de Peso - Backups';
const MANTER_BACKUPS = 8;

function fazerBackup_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  let pasta = null;
  const idPasta = props.getProperty('PASTA_BACKUP_ID');
  if (idPasta) { try { pasta = DriveApp.getFolderById(idPasta); if (pasta.isTrashed()) pasta = null; } catch (e) { pasta = null; } }
  if (!pasta) {
    pasta = DriveApp.createFolder(PASTA_BACKUP);
    props.setProperty('PASTA_BACKUP_ID', pasta.getId());
  }
  const nome = 'Backup Controle de Peso ' + Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd-MM-yyyy HH.mm');
  DriveApp.getFileById(ss.getId()).makeCopy(nome, pasta);

  // mantém só os mais recentes
  const arquivos = [];
  const it = pasta.getFiles();
  while (it.hasNext()) arquivos.push(it.next());
  arquivos.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  arquivos.slice(MANTER_BACKUPS).forEach(function (a) { a.setTrashed(true); });

  props.setProperty('ULTIMO_BACKUP', new Date().toISOString());
  return { nome: nome, pastaUrl: pasta.getUrl() };
}

function statusBackup_() {
  const props = PropertiesService.getScriptProperties();
  let ativo = false;
  let pastaUrl = '';
  try {
    ativo = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'backupSemanal'; });
    const idPasta = props.getProperty('PASTA_BACKUP_ID');
    if (idPasta) pastaUrl = DriveApp.getFolderById(idPasta).getUrl();
  } catch (e) { /* sem autorização ainda */ }
  return { ativo: ativo, ultimo: props.getProperty('ULTIMO_BACKUP') || '', pastaUrl: pastaUrl, manter: MANTER_BACKUPS };
}

/**
 * Importa dados antigos salvos no navegador (modo local) SEM apagar nada da planilha.
 * Pacientes novos ficam sob responsabilidade de quem importou; ids já existentes são ignorados.
 */
function importar_(ses, pacientes, registros, compras) {
  compras = compras || [];
  const existentesP = {};
  ler_('pacientes').forEach(function (x) { existentesP[String(x.id)] = x; });
  const existentesR = {};
  ler_('registros').forEach(function (x) { existentesR[String(x.id)] = true; });

  const novosP = [];
  const permitidos = {};
  pacientes.forEach(function (pac) {
    if (!pac || !pac.id) return;
    const ex = existentesP[String(pac.id)];
    if (ex) {
      if (ehAdmin_(ses) || String(ex.responsavelId) === String(ses.id)) permitidos[String(pac.id)] = true;
      return;
    }
    pac.responsavelId = ses.id;
    pac.linkToken = '';
    pac.linkExpira = '';
    novosP.push(pac);
    permitidos[String(pac.id)] = true;
  });
  const novosR = registros.filter(function (r) {
    return r && r.id && permitidos[String(r.pacienteId)] && !existentesR[String(r.id)];
  });
  const existentesC = {};
  ler_('compras').forEach(function (x) { existentesC[String(x.id)] = true; });
  const novosC = compras.filter(function (c) {
    return c && c.id && permitidos[String(c.pacienteId)] && !existentesC[String(c.id)];
  });
  anexar_('pacientes', novosP);
  anexar_('registros', novosR);
  anexar_('compras', novosC);
  return { pacientes: novosP.length, registros: novosR.length, compras: novosC.length };
}

function anexar_(chave, lista) {
  if (!lista.length) return;
  const def = ABAS[chave];
  const aba = obterAba_(chave);
  const linhas = lista.map(function (o) { return linha_(def, o); });
  aba.getRange(aba.getLastRow() + 1, 1, linhas.length, def.colunas.length).setNumberFormat('@').setValues(linhas);
}

function exigirAdmin_(ses) {
  if (ses.perfil !== 'admin') throw new Error('Apenas administradores podem fazer isso.');
}

/**
 * Regra para senhas NOVAS (criação de usuário e troca de senha): somente números, 6 a 12 dígitos,
 * sem sequências óbvias. Senhas antigas com letras continuam funcionando no login até serem trocadas.
 */
function validarSenha_(s) {
  s = String(s || '');
  if (!/^\d{6,12}$/.test(s)) throw new Error('A senha deve ter de 6 a 12 números (somente dígitos).');
  if (pinFraco_(s)) throw new Error('Senha muito fácil (ex.: 123456, 111111). Escolha outra sequência de números.');
}

function pinFraco_(s) {
  if (/^(\d)\1+$/.test(s)) return true;
  return '01234567890123456789'.indexOf(s) >= 0 || '98765432109876543210'.indexOf(s) >= 0;
}

function hash_(senha, salt) {
  let h = salt + '|' + senha;
  for (let i = 0; i < ITERACOES_HASH; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h, Utilities.Charset.UTF_8));
  }
  return h;
}

function gerarSalt_() {
  return Utilities.getUuid().replace(/-/g, '');
}

/** Senha provisória numérica de 8 dígitos (não óbvia). */
function gerarSenha_() {
  let s;
  do {
    s = '';
    const bytes = Utilities.getUuid().replace(/\D/g, '') + Utilities.getUuid().replace(/\D/g, '');
    for (let i = 0; i < 8; i++) s += bytes.charAt(i) || String(Math.floor(Math.random() * 10));
  } while (pinFraco_(s));
  return s;
}

// ==========================================================
// Planilha
// ==========================================================
function resposta_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function exigirId_(p) {
  if (!p || !p.id) throw new Error('Registro sem id.');
}

function obterAba_(chave) {
  const def = ABAS[chave];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let aba = ss.getSheetByName(def.nome);
  if (!aba) {
    aba = ss.insertSheet(def.nome);
    aba.getRange(1, 1, 1, def.colunas.length).setValues([def.colunas]).setFontWeight('bold');
    aba.setFrozenRows(1);
    // Texto puro: evita que o Sheets converta datas/telefones automaticamente.
    aba.getRange(1, 1, aba.getMaxRows(), def.colunas.length).setNumberFormat('@');
  } else if (aba.getLastColumn() < def.colunas.length) {
    // Atualização: acrescenta colunas novas (ex.: medidas corporais) sem mexer nos dados.
    const inicio = aba.getLastColumn() + 1;
    const novas = def.colunas.slice(inicio - 1);
    if (aba.getMaxColumns() < def.colunas.length) aba.insertColumnsAfter(aba.getMaxColumns(), def.colunas.length - aba.getMaxColumns());
    aba.getRange(1, inicio, 1, novas.length).setValues([novas]).setFontWeight('bold');
    aba.getRange(1, inicio, aba.getMaxRows(), novas.length).setNumberFormat('@');
  }
  return aba;
}

function valorParaJson_(col, v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  if (v === '' || v === null) return COLUNAS_NUMERICAS.indexOf(col) >= 0 ? null : '';
  if (COLUNAS_NUMERICAS.indexOf(col) >= 0) {
    const n = Number(String(v).replace(',', '.'));
    return isNaN(n) ? null : n;
  }
  return String(v);
}

function ler_(chave) {
  const def = ABAS[chave];
  const aba = obterAba_(chave);
  const ultima = aba.getLastRow();
  if (ultima < 2) return [];
  const valores = aba.getRange(2, 1, ultima - 1, def.colunas.length).getValues();
  return valores
    .filter(function (l) { return l[0] !== ''; })
    .map(function (l) {
      const o = {};
      def.colunas.forEach(function (c, i) { o[c] = valorParaJson_(c, l[i]); });
      return o;
    });
}

function linha_(def, obj) {
  return def.colunas.map(function (c) {
    const v = obj[c];
    return v === null || v === undefined ? '' : String(v);
  });
}

function gravar_(chave, obj) {
  const def = ABAS[chave];
  const aba = obterAba_(chave);
  const ultima = aba.getLastRow();
  const linha = linha_(def, obj);
  if (ultima >= 2) {
    const ids = aba.getRange(2, 1, ultima - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(obj.id)) {
        aba.getRange(i + 2, 1, 1, linha.length).setValues([linha]);
        return;
      }
    }
  }
  aba.getRange(ultima + 1, 1, 1, linha.length).setNumberFormat('@').setValues([linha]);
}

function apagarOnde_(chave, condicao) {
  const def = ABAS[chave];
  const aba = obterAba_(chave);
  const ultima = aba.getLastRow();
  if (ultima < 2) return;
  const valores = aba.getRange(2, 1, ultima - 1, def.colunas.length).getValues();
  for (let i = valores.length - 1; i >= 0; i--) {
    const o = {};
    def.colunas.forEach(function (c, j) { o[c] = valores[i][j]; });
    if (condicao(o)) aba.deleteRow(i + 2);
  }
}

function substituir_(chave, lista) {
  const def = ABAS[chave];
  const aba = obterAba_(chave);
  const ultima = aba.getLastRow();
  if (ultima >= 2) aba.getRange(2, 1, ultima - 1, def.colunas.length).clearContent();
  if (!lista.length) return;
  const linhas = lista.map(function (o) { return linha_(def, o); });
  aba.getRange(2, 1, linhas.length, def.colunas.length).setNumberFormat('@').setValues(linhas);
}
