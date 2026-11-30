// ==========================================================
// Store — dados e autenticação.
// Modo "local":  dados no navegador (localStorage), protegidos por senha local.
// Modo "sheets": dados na Planilha Google via Apps Script, com login por
//                usuário e senha validado no servidor. Nada fica salvo no
//                navegador além da sessão (que expira).
// ==========================================================

const Store = (() => {
  const KEY_DATA = "cp_dados_v1";
  const KEY_CFG = "cp_config_v1";
  const KEY_SESSAO = "cp_sessao_v1";      // sessionStorage
  const KEY_SENHA_LOCAL = "cp_senha_local_v1";
  const KEY_LOCAL_OK = "cp_local_ok_v1";  // sessionStorage

  // Endereço do App da Web (Apps Script) já gravado: qualquer aparelho abre direto no login.
  // Sozinho ele não dá acesso a nada — todos os dados exigem usuário e senha.
  const URL_PADRAO = "https://script.google.com/macros/s/AKfycbzm4LurVfOxvUAssVQMu2SCBEoHgBlSjmDQbsCpk25KtUZhvtWp63_lsyd9RBIDIa2qgQ/exec";

  let data = { pacientes: [], registros: [], compras: [] };
  let cfg = { modo: URL_PADRAO ? "sheets" : "local", url: URL_PADRAO };
  let sessao = null; // { sessao, usuario: { id, nome, usuario, perfil, trocarSenha } }

  // Medidas corporais (cm): no paciente ficam como "<medida>Inicial"; em cada registro, "<medida>".
  const MEDIDAS = ["cintura", "abdomen", "quadril", "braco", "coxa"];
  // Exames e sinais vitais (opcionais em cada registro)
  const VITAIS = ["paSis", "paDia", "glicemia", "hba1c", "colesterol", "triglicerides"];

  // ---------- utilidades ----------
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const agora = () => new Date().toISOString();
  const num = (v) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));

  function normPaciente(p) {
    const medidas = {};
    MEDIDAS.forEach((m) => { medidas[m + "Inicial"] = num(p[m + "Inicial"]); });
    return {
      ...medidas,
      id: String(p.id),
      nome: String(p.nome || "").trim(),
      telefone: String(p.telefone || ""),
      publico: String(p.publico || "").trim(),
      dataInicio: String(p.dataInicio || "").slice(0, 10),
      pesoInicial: num(p.pesoInicial),
      doseInicial: num(p.doseInicial),
      pesoMeta: num(p.pesoMeta),
      altura: num(p.altura),
      observacoes: String(p.observacoes || ""),
      responsavelId: String(p.responsavelId || ""),
      consentimento: p.consentimento === true || p.consentimento === "true",
      consentimentoData: String(p.consentimentoData || "").slice(0, 10),
      consentimentoPor: String(p.consentimentoPor || ""),
      linkToken: String(p.linkToken || ""),
      linkExpira: String(p.linkExpira || "").slice(0, 10),
      ativo: !(p.ativo === false || p.ativo === "false" || p.ativo === "FALSE"),
      criadoEm: p.criadoEm || agora(),
      atualizadoEm: p.atualizadoEm || agora(),
    };
  }

  function normRegistro(r) {
    const medidas = {};
    MEDIDAS.forEach((m) => { medidas[m] = num(r[m]); });
    VITAIS.forEach((m) => { medidas[m] = num(r[m]); });
    return {
      ...medidas,
      origem: String(r.origem || ""), // "paciente" quando enviado pelo link do paciente
      id: String(r.id),
      pacienteId: String(r.pacienteId),
      data: String(r.data || "").slice(0, 10),
      peso: num(r.peso),
      doseMg: num(r.doseMg),
      observacao: String(r.observacao || ""),
      efeitos: String(r.efeitos || ""),          // códigos separados por vírgula (ex.: "nausea,constipacao")
      intensidade: String(r.intensidade || ""),  // leve | moderado | intenso
      criadoEm: r.criadoEm || agora(),
    };
  }

  // Compra de frascos-ampola (estoque de medicação do paciente)
  function normCompra(c) {
    return {
      id: String(c.id),
      pacienteId: String(c.pacienteId),
      data: String(c.data || "").slice(0, 10),
      frascos: num(c.frascos) || 0,
      mgPorFrasco: num(c.mgPorFrasco) || 0,
      observacao: String(c.observacao || ""),
      criadoEm: c.criadoEm || agora(),
    };
  }

  function normalizar(d) {
    return {
      pacientes: (d.pacientes || []).filter((p) => p.id).map(normPaciente),
      registros: (d.registros || []).filter((r) => r.id && r.pacienteId).map(normRegistro),
      compras: (d.compras || []).filter((c) => c.id && c.pacienteId).map(normCompra),
    };
  }

  const nuvem = () => cfg.modo === "sheets";

  // No modo planilha os dados ficam só na memória (nada de saúde salvo no aparelho).
  function salvarCache() {
    if (!nuvem()) localStorage.setItem(KEY_DATA, JSON.stringify(data));
  }

  function lerCacheLocal() {
    try {
      return normalizar(JSON.parse(localStorage.getItem(KEY_DATA)) || {});
    } catch {
      return { pacientes: [], registros: [], compras: [] };
    }
  }

  // ---------- Google Apps Script ----------
  class ErroAuth extends Error {
    constructor(msg) { super(msg); this.code = "AUTH"; }
  }

  async function api(action, payload, url = cfg.url) {
    if (!url) throw new Error("Endereço da planilha não configurado.");
    let res;
    try {
      // text/plain evita a verificação CORS (preflight), que o Apps Script não suporta.
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ sessao: sessao ? sessao.sessao : null, action, payload }),
        redirect: "follow",
      });
    } catch {
      throw new Error("Sem conexão com a planilha. Verifique a internet.");
    }
    if (!res.ok) throw new Error(`Falha de comunicação (${res.status}).`);
    let json;
    try {
      json = await res.json();
    } catch {
      throw new Error("Resposta inválida. Confira se a URL termina em /exec e se a implantação está com acesso para 'Qualquer pessoa'.");
    }
    if (!json.ok) {
      if (json.code === "AUTH") {
        limparSessao();
        throw new ErroAuth(json.error || "Sessão expirada. Entre novamente.");
      }
      throw new Error(json.error || "Erro no servidor.");
    }
    return json.data;
  }

  function limparSessao() {
    sessao = null;
    sessionStorage.removeItem(KEY_SESSAO);
  }

  // ---------- Senha local (PBKDF2) ----------
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  async function pbkdf2(senha, saltB64, iter) {
    if (!(window.crypto && crypto.subtle)) {
      throw new Error("Este navegador não permite criptografia neste endereço. Abra pelo Live Server (localhost) ou por HTTPS.");
    }
    const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
    const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, chave, 256);
    return b64(bits);
  }

  // ---------- API pública ----------
  return {
    uid,
    ErroAuth,
    get config() { return { ...cfg }; },
    get pacientes() { return data.pacientes; },
    get registros() { return data.registros; },
    get modo() { return cfg.modo; },
    urlPadrao: URL_PADRAO,
    get permiteLocal() { return !URL_PADRAO || !!window.CP_PERMITIR_MODO_LOCAL; },
    get usuario() {
      if (nuvem()) return sessao ? sessao.usuario : null;
      return { id: "local", nome: "Usuário local", usuario: "local", perfil: "admin" };
    },

    carregarConfig() {
      try {
        const salvo = JSON.parse(localStorage.getItem(KEY_CFG));
        if (salvo) cfg = { modo: salvo.modo === "sheets" ? "sheets" : "local", url: salvo.url || URL_PADRAO };
      } catch { /* mantém padrão */ }
      // No site publicado, sempre usa a planilha: ignora testes antigos do modo local
      // (o modo local só existe na prévia/demonstração).
      if (URL_PADRAO && !window.CP_PERMITIR_MODO_LOCAL) {
        cfg = { modo: "sheets", url: cfg.modo === "sheets" && cfg.url ? cfg.url : URL_PADRAO };
      }
      try { sessao = JSON.parse(sessionStorage.getItem(KEY_SESSAO)); } catch { sessao = null; }
      return this.config;
    },

    salvarConfig(novo) {
      const mudouModo = novo.modo && novo.modo !== cfg.modo;
      const mudouUrl = novo.url !== undefined && novo.url !== cfg.url;
      cfg = { ...cfg, ...novo };
      localStorage.setItem(KEY_CFG, JSON.stringify({ modo: cfg.modo, url: cfg.url }));
      if (mudouModo || mudouUrl) {
        limparSessao();
        sessionStorage.removeItem(KEY_LOCAL_OK);
        data = { pacientes: [], registros: [], compras: [] };
      }
    },

    // ======== Autenticação ========
    autenticado() {
      if (nuvem()) return !!(sessao && sessao.sessao);
      return sessionStorage.getItem(KEY_LOCAL_OK) === "1" && this.temSenhaLocal();
    },

    /** Verifica se a URL responde e se já há usuários cadastrados. */
    async ping(url = cfg.url) {
      return api("ping", null, url);
    },

    async login(usuario, senha) {
      const r = await api("login", { usuario, senha });
      sessao = { sessao: r.sessao, usuario: r.usuario };
      sessionStorage.setItem(KEY_SESSAO, JSON.stringify(sessao));
      return r.usuario;
    },

    async logout() {
      if (nuvem() && sessao) {
        try { await api("logout"); } catch { /* sessão pode já ter expirado */ }
      }
      limparSessao();
      sessionStorage.removeItem(KEY_LOCAL_OK);
      data = { pacientes: [], registros: [], compras: [] };
    },

    async trocarSenha(atual, nova) {
      if (nuvem()) {
        await api("trocarSenha", { atual, nova });
        sessao.usuario.trocarSenha = false;
        sessionStorage.setItem(KEY_SESSAO, JSON.stringify(sessao));
        return;
      }
      if (!(await this.conferirSenhaLocal(atual))) throw new Error("Senha atual incorreta.");
      await this.criarSenhaLocal(nova);
    },

    // --- senha local ---
    temSenhaLocal() {
      return !!localStorage.getItem(KEY_SENHA_LOCAL);
    },
    async criarSenhaLocal(senha) {
      const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
      const iter = 150000;
      const hash = await pbkdf2(senha, salt, iter);
      localStorage.setItem(KEY_SENHA_LOCAL, JSON.stringify({ salt, iter, hash }));
      sessionStorage.setItem(KEY_LOCAL_OK, "1");
    },
    async conferirSenhaLocal(senha) {
      const s = JSON.parse(localStorage.getItem(KEY_SENHA_LOCAL) || "null");
      if (!s) return false;
      return (await pbkdf2(senha, s.salt, s.iter)) === s.hash;
    },
    async entrarLocal(senha) {
      if (!(await this.conferirSenhaLocal(senha))) throw new Error("Senha incorreta.");
      sessionStorage.setItem(KEY_LOCAL_OK, "1");
    },
    /** Esqueceu a senha local: apaga dados e senha deste navegador. */
    apagarTudoLocal() {
      localStorage.removeItem(KEY_SENHA_LOCAL);
      localStorage.removeItem(KEY_DATA);
      sessionStorage.removeItem(KEY_LOCAL_OK);
      data = { pacientes: [], registros: [], compras: [] };
    },
    dadosLocaisSalvos() {
      return lerCacheLocal();
    },
    /** Traz para a planilha os dados antigos do modo local (sem apagar nada lá) e recarrega. */
    async importarLocais() {
      const locais = lerCacheLocal();
      const r = await api("importar", locais);
      data = normalizar(await api("list"));
      return r;
    },
    apagarDadosLocais() {
      localStorage.removeItem(KEY_DATA);
    },

    // --- usuários (somente administrador, modo planilha) ---
    listarUsuarios() { return api("listUsuarios"); },
    salvarUsuario(u) { return api("salvarUsuario", u); },
    excluirUsuario(id) { return api("excluirUsuario", { id }); },

    // --- link do paciente (modo planilha) ---
    async definirLinkPaciente(id, ativar) {
      const r = await api(ativar ? "gerarLinkPaciente" : "desativarLinkPaciente", { id });
      const p = this.paciente(id);
      if (p) { p.linkToken = String(r.linkToken || ""); p.linkExpira = String(r.linkExpira || "").slice(0, 10); }
      return r;
    },

    // --- histórico e backup (somente administrador, modo planilha) ---
    listarHistorico() { return api("listHistorico"); },
    statusBackup() { return api("statusBackup"); },
    backupAgora() { return api("backupAgora"); },

    // ======== Dados ========
    async carregar() {
      if (!nuvem()) {
        data = lerCacheLocal();
        return;
      }
      data = normalizar(await api("list"));
    },

    paciente(id) {
      return data.pacientes.find((p) => p.id === id) || null;
    },

    registrosDe(pacienteId) {
      return data.registros
        .filter((r) => r.pacienteId === pacienteId)
        .sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm));
    },

    get compras() { return data.compras; },
    comprasDe(pacienteId) {
      return data.compras
        .filter((c) => c.pacienteId === pacienteId)
        .sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm));
    },
    async salvarCompra(entrada) {
      const existente = entrada.id ? data.compras.find((c) => c.id === entrada.id) : null;
      const c = normCompra({ ...existente, ...entrada, id: entrada.id || uid(), criadoEm: existente ? existente.criadoEm : agora() });
      if (nuvem()) await api("upsertCompra", c);
      const i = data.compras.findIndex((x) => x.id === c.id);
      if (i >= 0) data.compras[i] = c; else data.compras.push(c);
      salvarCache();
      return c;
    },
    async excluirCompra(id) {
      if (nuvem()) await api("deleteCompra", { id });
      data.compras = data.compras.filter((c) => c.id !== id);
      salvarCache();
    },

    async salvarPaciente(entrada) {
      const existente = entrada.id ? this.paciente(entrada.id) : null;
      const p = normPaciente({
        ...existente,
        ...entrada,
        id: entrada.id || uid(),
        criadoEm: existente ? existente.criadoEm : agora(),
        atualizadoEm: agora(),
      });
      // Consentimento: data/autor no momento em que foi marcado (no modo planilha o servidor define)
      if (p.consentimento && !(existente && existente.consentimento)) {
        p.consentimentoData = agora().slice(0, 10);
        p.consentimentoPor = this.usuario ? this.usuario.nome : "";
      } else if (!p.consentimento) {
        p.consentimentoData = "";
        p.consentimentoPor = "";
      }
      if (nuvem()) {
        const r = await api("upsertPaciente", p);
        if (r && r.responsavelId !== undefined) p.responsavelId = String(r.responsavelId || "");
        if (r && r.consentimento !== undefined) {
          p.consentimento = r.consentimento === "true";
          p.consentimentoData = String(r.consentimentoData || "").slice(0, 10);
          p.consentimentoPor = String(r.consentimentoPor || "");
        }
      }
      const i = data.pacientes.findIndex((x) => x.id === p.id);
      if (i >= 0) data.pacientes[i] = p; else data.pacientes.push(p);
      salvarCache();
      return p;
    },

    async excluirPaciente(id) {
      if (nuvem()) await api("deletePaciente", { id });
      data.pacientes = data.pacientes.filter((p) => p.id !== id);
      data.registros = data.registros.filter((r) => r.pacienteId !== id);
      data.compras = data.compras.filter((c) => c.pacienteId !== id);
      salvarCache();
    },

    async salvarRegistro(entrada) {
      const existente = entrada.id ? data.registros.find((r) => r.id === entrada.id) : null;
      const r = normRegistro({
        ...existente,
        ...entrada,
        id: entrada.id || uid(),
        criadoEm: existente ? existente.criadoEm : agora(),
      });
      if (nuvem()) await api("upsertRegistro", r);
      const i = data.registros.findIndex((x) => x.id === r.id);
      if (i >= 0) data.registros[i] = r; else data.registros.push(r);
      salvarCache();
      return r;
    },

    async excluirRegistro(id) {
      if (nuvem()) await api("deleteRegistro", { id });
      data.registros = data.registros.filter((r) => r.id !== id);
      salvarCache();
    },

    /** Substitui todos os dados (importar backup ou enviar para a planilha). */
    async substituirTudo(novo) {
      const n = normalizar(novo);
      if (nuvem()) await api("replaceAll", n);
      data = n;
      salvarCache();
    },

    exportar() {
      return JSON.parse(JSON.stringify(data));
    },
  };
})();
