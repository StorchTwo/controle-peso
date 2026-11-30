// ==========================================================
// Controle Semanal de Peso — aplicação
// Rotas: #/painel  #/pacientes  #/paciente/:id  #/registrar  #/config
// ==========================================================

(() => {
  "use strict";

  // ---------------------------------------------------------
  // Utilidades
  // ---------------------------------------------------------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const DOSES = [2.5, 5, 7.5, 10, 12.5, 15];

  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const nf1 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nfDose = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
  const kg = (v) => (v === null || v === undefined || isNaN(v) ? "—" : nf1.format(v) + " kg");
  const mg = (v) => (v === null || v === undefined ? "—" : nfDose.format(v) + " mg");
  const pct = (v) => (v === null || isNaN(v) ? "—" : nf1.format(v) + "%");
  const cm = (v) => (v === null || v === undefined || isNaN(v) ? "—" : nf1.format(v) + " cm");

  const MEDIDAS = [
    { k: "cintura", nome: "Cintura" },
    { k: "abdomen", nome: "Abdômen" },
    { k: "quadril", nome: "Quadril" },
    { k: "braco", nome: "Braço" },
    { k: "coxa", nome: "Coxa" },
  ];
  // Efeitos colaterais/adesão relatados a cada aplicação
  const EFEITOS = [
    { k: "nausea", nome: "Náusea" },
    { k: "vomito", nome: "Vômito" },
    { k: "constipacao", nome: "Intestino preso" },
    { k: "diarreia", nome: "Diarreia" },
    { k: "refluxo", nome: "Refluxo / azia" },
    { k: "dor_abdominal", nome: "Dor abdominal" },
    { k: "sem_apetite", nome: "Falta de apetite" },
    { k: "fadiga", nome: "Cansaço" },
    { k: "tontura", nome: "Tontura" },
    { k: "reacao_local", nome: "Reação no local" },
    { k: "esquecida", nome: "Dose esquecida" },
  ];
  const INTENSIDADES = { leve: "Leve", moderado: "Moderado", intenso: "Intenso" };
  const nomeEfeito = (k) => (EFEITOS.find((e) => e.k === k) || { nome: k }).nome;
  const listaEfeitos = (reg) => String((reg && reg.efeitos) || "").split(",").map((s) => s.trim()).filter(Boolean);
  const efeitosHtml = (reg) => {
    const l = listaEfeitos(reg);
    if (!l.length) return "";
    const cls = reg.intensidade ? " chip--" + reg.intensidade : "";
    return `<span class="chips">${l.map((k) => `<span class="chip${k === "esquecida" ? " chip--alerta" : cls}">${esc(nomeEfeito(k))}</span>`).join("")}` +
      `${reg.intensidade ? `<span class="chip-int">${INTENSIDADES[reg.intensidade] || ""}</span>` : ""}</span>`;
  };

  // Exames e sinais vitais (opcionais em cada registro)
  const VITAIS = [
    { k: "paSis", nome: "Pressão sistólica", un: "mmHg", min: 70, max: 250, step: 1 },
    { k: "paDia", nome: "Pressão diastólica", un: "mmHg", min: 40, max: 150, step: 1 },
    { k: "glicemia", nome: "Glicemia de jejum", un: "mg/dL", min: 40, max: 600, step: 1 },
    { k: "hba1c", nome: "Hemoglobina glicada (HbA1c)", un: "%", min: 3, max: 20, step: 0.1 },
    { k: "colesterol", nome: "Colesterol total", un: "mg/dL", min: 50, max: 500, step: 1 },
    { k: "triglicerides", nome: "Triglicerídeos", un: "mg/dL", min: 20, max: 2000, step: 1 },
  ];
  const fmtVital = (k, v) => {
    if (v === null || v === undefined || isNaN(v)) return "—";
    const def = VITAIS.find((x) => x.k === k);
    return k === "hba1c" ? nf1.format(v) + "%" : Math.round(v) + " " + def.un;
  };
  const textoPA = (reg) => (reg && reg.paSis != null && reg.paDia != null ? `${Math.round(reg.paSis)}/${Math.round(reg.paDia)}` : null);

  const numOuNull = (v) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));

  // Datas: internamente AAAA-MM-DD; na tela sempre DD/MM/AAAA.
  const isoParaBr = (s) => (s ? s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4) : "");
  function brParaIso(s) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s || "").trim());
    if (!m) return null;
    const [, d, mes, ano] = m;
    if (+ano < 1900 || +ano > 2100) return null;
    const iso = `${ano}-${mes}-${d}`;
    const t = new Date(iso + "T00:00:00");
    if (isNaN(t) || t.getDate() !== +d || t.getMonth() + 1 !== +mes) return null;
    return iso;
  }

  /** HTML de um campo de data dd/mm/aaaa com botão de calendário. */
  const campoData = (nome, iso, extra = "") =>
    `<span class="date"><input class="input" name="${nome}" ${extra} data-date inputmode="numeric" placeholder="dd/mm/aaaa" maxlength="10" autocomplete="off" value="${isoParaBr(iso)}" />` +
    `<button type="button" class="icon-btn date__btn" aria-label="Abrir calendário" tabindex="-1">📅</button>` +
    `<input type="date" class="date__native" tabindex="-1" aria-hidden="true" /></span>`;

  // Máscara: digita só números e as barras entram sozinhas (capture = roda antes dos outros listeners)
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.hasAttribute("data-date")) return;
    if (e.inputType && e.inputType.startsWith("delete")) return;
    let d = t.value.replace(/\D/g, "").slice(0, 8);
    if (d.length > 4) d = d.slice(0, 2) + "/" + d.slice(2, 4) + "/" + d.slice(4);
    else if (d.length > 2) d = d.slice(0, 2) + "/" + d.slice(2);
    t.value = d;
  }, true);

  // Botão de calendário: abre o seletor nativo e devolve a data em dd/mm/aaaa
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".date__btn");
    if (!btn) return;
    e.preventDefault();
    const box = btn.closest(".date");
    const texto = $("input[data-date]", box);
    const nativo = $(".date__native", box);
    nativo.value = brParaIso(texto.value) || hoje();
    try { nativo.showPicker(); } catch { nativo.focus(); nativo.click(); }
  });
  document.addEventListener("change", (e) => {
    const nativo = e.target;
    if (!(nativo instanceof HTMLInputElement) || !nativo.classList.contains("date__native") || !nativo.value) return;
    const texto = $("input[data-date]", nativo.closest(".date"));
    texto.value = isoParaBr(nativo.value);
    texto.dispatchEvent(new Event("input", { bubbles: true }));
    texto.dispatchEvent(new Event("change", { bubbles: true }));
    texto.focus();
  });

  // Abas (dentro de formulários)
  function mostrarAba(raiz, aba) {
    $$("[data-tab]", raiz).forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === aba)));
    $$("[data-panel]", raiz).forEach((p) => { p.hidden = p.dataset.panel !== aba; });
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (b) mostrarAba(b.closest("form") || document, b.dataset.tab);
  });

  const hoje = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  };
  const dt = (s) => new Date(s + "T00:00:00");
  const diasEntre = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
  const fmtData = (s) => (s ? s.split("-").reverse().join("/") : "—");
  const fmtCurta = (s) => (s ? s.slice(8, 10) + "/" + s.slice(5, 7) : "");
  const addDias = (s, n) => {
    const d = dt(s);
    d.setDate(d.getDate() + n);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  };
  const iniciais = (nome) =>
    nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "?";
  const debounce = (fn, ms = 150) => {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  };

  // ---------------------------------------------------------
  // Cálculos por paciente
  // ---------------------------------------------------------
  function resumo(p) {
    const regs = Store.registrosDe(p.id);
    const regsPeso = regs.filter((x) => x.peso != null); // registros só de medidas não contam como pesagem
    const ultimo = regsPeso[regsPeso.length - 1] || null;
    const pesoAtual = ultimo ? ultimo.peso : p.pesoInicial;
    const perdido = p.pesoInicial != null && pesoAtual != null ? p.pesoInicial - pesoAtual : null;
    const perdidoPct = perdido != null && p.pesoInicial ? (perdido / p.pesoInicial) * 100 : null;
    const comDose = [...regs].reverse().find((r) => r.doseMg != null);
    const doseAtual = comDose ? comDose.doseMg : p.doseInicial;
    const ultimaData = ultimo ? ultimo.data : null;
    const ref = ultimaData || p.dataInicio;
    const dias = ref ? diasEntre(ref, hoje()) : 0;

    let status;
    if (!p.ativo) status = { cls: "off", txt: "Inativo" };
    else if (dias <= 7) status = { cls: "ok", txt: "Em dia" };
    else if (dias <= 14) status = { cls: "warn", txt: "Pendente" };
    else status = { cls: "late", txt: "Atrasado" };

    const anterior = regsPeso.length >= 2 ? regsPeso[regsPeso.length - 2].peso : p.pesoInicial;
    const variacaoUltima = ultimo && anterior != null ? anterior - ultimo.peso : null;
    const imc = p.altura && pesoAtual ? pesoAtual / Math.pow(p.altura / 100, 2) : null;
    const metaProg =
      p.pesoMeta && p.pesoInicial > p.pesoMeta && perdido != null
        ? Math.max(0, Math.min(1, perdido / (p.pesoInicial - p.pesoMeta)))
        : null;
    const semanas = p.dataInicio ? Math.max(0, Math.floor(diasEntre(p.dataInicio, hoje()) / 7)) : 0;

    // Medidas: base = medida inicial do cadastro (ou a 1ª registrada); atual = última registrada
    const medidas = {};
    MEDIDAS.forEach(({ k }) => {
      const com = regs.filter((x) => x[k] != null);
      const inicial = p[k + "Inicial"] != null ? p[k + "Inicial"] : com.length ? com[0][k] : null;
      const ult = com[com.length - 1];
      const atual = ult ? ult[k] : inicial;
      medidas[k] = {
        inicial,
        atual,
        dataAtual: ult ? ult.data : null,
        perdido: inicial != null && atual != null && (ult && (p[k + "Inicial"] != null || com.length > 1)) ? inicial - atual : null,
      };
    });
    const temMedidas = MEDIDAS.some(({ k }) => medidas[k].inicial != null);

    // Dose: desde quando está na dose atual (lembrete para a equipe avaliar ajuste com o médico)
    const comDoseAsc = regs.filter((x) => x.doseMg != null);
    let doseDesde = p.dataInicio;
    for (let i = comDoseAsc.length - 1; i >= 0; i--) {
      if (comDoseAsc[i].doseMg !== doseAtual) break;
      doseDesde = i === 0 && p.doseInicial === doseAtual ? p.dataInicio : comDoseAsc[i].data;
    }
    const semanasNaDose = doseDesde ? Math.max(0, Math.floor(diasEntre(doseDesde, hoje()) / 7)) : 0;
    const revisarDose = p.ativo && doseAtual != null && doseAtual < 15 && semanasNaDose >= 4;

    // Aplicação semanal: próxima = última aplicação registrada (ou início) + 7 dias
    const ultimaAplicacao = comDoseAsc.length ? comDoseAsc[comDoseAsc.length - 1].data : p.dataInicio;
    const proximaAplicacao = ultimaAplicacao ? addDias(ultimaAplicacao, 7) : null;

    // Efeitos colaterais
    const regsEfeitos = regs.filter((x) => listaEfeitos(x).length);
    const contagemEfeitos = {};
    regsEfeitos.forEach((x) => listaEfeitos(x).forEach((k) => { contagemEfeitos[k] = (contagemEfeitos[k] || 0) + 1; }));
    const efeitoIntensoRecente = regsEfeitos.filter((x) => x.intensidade === "intenso" && diasEntre(x.data, hoje()) <= 14).pop() || null;

    // Alertas clínicos automáticos (lembretes para a equipe revisar com o médico)
    const alertas = [];
    if (p.ativo) {
      const n = regsPeso.length;
      if (n >= 1) {
        const ult = regsPeso[n - 1];
        const ref = n >= 2 ? regsPeso[n - 2] : { data: p.dataInicio, peso: p.pesoInicial };
        const intervalo = diasEntre(ref.data, ult.data);
        if (intervalo >= 5 && ref.peso != null) {
          const porSemana = (ref.peso - ult.peso) / (intervalo / 7);
          if (porSemana > 1.5 || (porSemana / ref.peso) * 100 > 2)
            alertas.push({ cls: "late", tipo: "rapida", txt: `Perda rápida: ${nf1.format(porSemana)} kg/semana` });
          if (ult.peso - ref.peso >= 1 && perdido > 0)
            alertas.push({ cls: "warn", tipo: "ganho", txt: `Ganho de ${nf1.format(ult.peso - ref.peso)} kg na última pesagem` });
        }
        // Platô: 3 semanas ou mais perdendo menos de 0,5 kg
        const corte = addDias(ult.data, -21);
        const base = [...regsPeso].reverse().find((x) => x.data <= corte) || (p.dataInicio && p.dataInicio <= corte ? { data: p.dataInicio, peso: p.pesoInicial } : null);
        if (base && base.peso != null && base.peso - ult.peso < 0.5 && regsPeso.filter((x) => x.data > base.data).length >= 2)
          alertas.push({ cls: "warn", tipo: "plato", txt: `Platô: ${nf1.format(Math.max(0, base.peso - ult.peso))} kg em ${Math.round(diasEntre(base.data, ult.data) / 7)} semanas` });
      }
      if (dias > 21) alertas.push({ cls: "late", tipo: "sumiu", txt: `Sem registro há ${dias} dias` });
    }

    // Estoque de medicação: frascos-ampola comprados × doses aplicadas desde a 1ª compra
    let estoque = null;
    const compras = Store.comprasDe(p.id);
    if (compras.length) {
      const inicio = compras[0].data;
      const totalMg = compras.reduce((s, c) => s + c.frascos * c.mgPorFrasco, 0);
      const frascos = compras.reduce((s, c) => s + c.frascos, 0);
      const aplicacoes = regs.filter((x) => x.doseMg > 0 && x.data >= inicio);
      // A aplicação do início do tratamento (dose inicial do cadastro) também consome o estoque,
      // exceto se já houver um registro com dose na própria data de início (não conta duas vezes).
      const contaInicial = p.doseInicial > 0 && !!p.dataInicio && p.dataInicio >= inicio &&
        !aplicacoes.some((x) => x.data === p.dataInicio);
      const usadoMg = aplicacoes.reduce((s, x) => s + x.doseMg, 0) + (contaInicial ? p.doseInicial : 0);
      const numAplicacoes = aplicacoes.length + (contaInicial ? 1 : 0);
      const saldoMg = Math.round((totalMg - usadoMg) * 100) / 100;
      const mgPorFrasco = compras[compras.length - 1].mgPorFrasco;
      const dose = doseAtual > 0 ? doseAtual : null;
      const dosesRestantes = dose ? Math.max(0, Math.floor(saldoMg / dose + 1e-9)) : null;
      const sobraMg = dose && saldoMg > 0 ? Math.round((saldoMg - dosesRestantes * dose) * 100) / 100 : 0;
      const frascosFechados = saldoMg > 0 && mgPorFrasco ? Math.floor(saldoMg / mgPorFrasco + 1e-9) : 0;
      const abertoMg = saldoMg > 0 ? Math.round((saldoMg - frascosFechados * mgPorFrasco) * 100) / 100 : 0;
      const ultimaDosePrevista = dosesRestantes > 0 && proximaAplicacao ? addDias(proximaAplicacao, 7 * (dosesRestantes - 1)) : null;
      estoque = { inicio, totalMg, frascos, usadoMg, aplicacoes: numAplicacoes, contaInicial, saldoMg, mgPorFrasco, dose, dosesRestantes, sobraMg, frascosFechados, abertoMg, ultimaDosePrevista };
      if (p.ativo && dose && dosesRestantes <= 1) {
        alertas.push({
          cls: dosesRestantes === 0 ? "late" : "warn", tipo: "estoque",
          txt: saldoMg < 0 ? `Estoque negativo: faltam ${mg(-saldoMg)} em compras registradas`
            : dosesRestantes === 0 ? `Sem medicação para a próxima dose de ${mg(dose)}` : `Medicação acabando: só 1 dose de ${mg(dose)}`,
        });
      }
    }

    // Marcos de conquista (5%, 10%, 15%, 20% do peso inicial e meta)
    const marcos = [];
    if (p.pesoInicial) {
      [5, 10, 15, 20].forEach((m) => {
        const x = regsPeso.find((y) => ((p.pesoInicial - y.peso) / p.pesoInicial) * 100 >= m);
        if (x) marcos.push({ id: m + "%", txt: `${m}% do peso inicial`, curto: `${m}%`, data: x.data });
      });
      if (p.pesoMeta) {
        const x = regsPeso.find((y) => y.peso <= p.pesoMeta);
        if (x) marcos.push({ id: "meta", txt: "meta de peso", curto: "Meta", data: x.data });
      }
    }

    // Exames e sinais vitais: primeiro e último valor de cada um
    const vitais = {};
    VITAIS.forEach(({ k }) => {
      const com = regs.filter((x) => x[k] != null);
      vitais[k] = { primeiro: com.length ? com[0][k] : null, atual: com.length ? com[com.length - 1][k] : null, data: com.length ? com[com.length - 1].data : null, n: com.length };
    });
    const regsVitais = regs.filter((x) => VITAIS.some(({ k }) => x[k] != null));

    return {
      regs, regsPeso, ultimo, pesoAtual, perdido, perdidoPct, doseAtual, ultimaData, dias, status, variacaoUltima, imc, metaProg, semanas,
      medidas, temMedidas, doseDesde, semanasNaDose, revisarDose, ultimaAplicacao, proximaAplicacao, regsEfeitos, contagemEfeitos, efeitoIntensoRecente,
      alertas, marcos, vitais, regsVitais, estoque,
    };
  }

  // Lembrete por WhatsApp (abre o WhatsApp com a mensagem pronta; nada é enviado automaticamente)
  function whatsLink(p, tipo = "pesagem", extra = "") {
    let d = String(p.telefone || "").replace(/\D/g, "");
    if (d.length < 10) return null;
    if (d.length <= 11) d = "55" + d.replace(/^0+/, "");
    const nome = p.nome.trim().split(/\s+/)[0];
    const temLink = Store.modo === "sheets" && linkAtivo(p);
    const convite = temLink ? ` Você pode enviar pelo seu link pessoal: ${urlLinkPaciente(p)}` : "";
    const msgs = {
      aplicacao: `Olá, ${nome}! Tudo bem? Passando para lembrar da sua aplicação desta semana. Depois, nos envie seu peso e conte como você está se sentindo.${convite} Qualquer dúvida, estamos à disposição!`,
      pesagem: `Olá, ${nome}! Tudo bem? Passando para lembrar da sua pesagem semanal do acompanhamento. Quando puder, nos envie seu peso de hoje e como você tem se sentido.${convite} Obrigado!`,
      parabens: `Parabéns, ${nome}! 🎉 Você alcançou ${extra}. Isso é resultado da sua dedicação. Continue assim, estamos com você!`,
      estoque: `Olá, ${nome}! Tudo bem? Pelo nosso controle, sua medicação está acabando: ${extra === "0" ? "não há mais doses para a próxima aplicação" : "resta apenas 1 dose"}. Vamos combinar a reposição para você não interromper o tratamento?`,
      link: `Olá, ${nome}! Este é o seu link pessoal para enviar seu peso semanal e contar como está se sentindo: ${extra}\n\nGuarde esta mensagem. O link é só seu, não compartilhe.`,
    };
    return "https://wa.me/" + d + "?text=" + encodeURIComponent(msgs[tipo] || msgs.pesagem);
  }
  function botaoWhats(p, tipo, compacto = false, extra = "", rotulo = "WhatsApp") {
    const link = whatsLink(p, tipo, extra);
    if (!link) return compacto ? "" : `<span class="hint" title="Cadastre o telefone do paciente para enviar pelo WhatsApp">sem WhatsApp</span>`;
    return `<a class="btn btn--ghost btn--sm btn--whats" href="${esc(link)}" target="_blank" rel="noopener" title="Abrir o WhatsApp com a mensagem pronta">${ICON.whats}${compacto ? "" : `<span>${esc(rotulo)}</span>`}</a>`;
  }

  // Link pessoal do paciente (envio sem login)
  const linkAtivo = (p) => !!(p.linkToken && p.linkExpira && p.linkExpira >= hoje());
  const urlLinkPaciente = (p) => new URL("enviar.html", location.href.split("#")[0]).href + "#t=" + p.linkToken;
  const diaSemana = (iso) => dt(iso).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");

  const badge = (s) => `<span class="badge badge--${s.cls}">${s.txt}</span>`;
  const perdaHtml = (v, sufixo = " kg") => {
    if (v === null || isNaN(v)) return "—";
    if (Math.abs(v) < 0.05) return `<span class="muted">0,0${sufixo}</span>`;
    return v > 0
      ? `<span class="loss">−${nf1.format(v)}${sufixo}</span>`
      : `<span class="gain">+${nf1.format(-v)}${sufixo}</span>`;
  };

  // ---------------------------------------------------------
  // UI: toast, loading, confirmação
  // ---------------------------------------------------------
  function toast(msg, tipo = "") {
    const el = document.createElement("div");
    el.className = "toast" + (tipo ? " toast--" + tipo : "");
    el.textContent = msg;
    $("#toasts").appendChild(el);
    setTimeout(() => el.remove(), tipo === "error" ? 6000 : 3000);
  }

  async function executar(fn, msgOk) {
    const loading = $("#loading");
    loading.hidden = false;
    try {
      const r = await fn();
      if (msgOk) toast(msgOk);
      return r;
    } catch (err) {
      console.error(err);
      if (err.code === "AUTH") mostrarLogin(err.message);
      else toast(err.message || "Algo deu errado.", "error");
      throw err;
    } finally {
      loading.hidden = true;
    }
  }

  function confirmar(titulo, texto, rotulo = "Excluir") {
    const dlg = $("#dlgConfirm");
    $("#confirmTitle").textContent = titulo;
    $("#confirmText").textContent = texto;
    $("#confirmOk").textContent = rotulo;
    dlg.returnValue = "";
    dlg.showModal();
    return new Promise((ok) => dlg.addEventListener("close", () => ok(dlg.returnValue === "ok"), { once: true }));
  }

  function atualizarSync() {
    const el = $("#syncStatus");
    const nuvem = Store.modo === "sheets";
    el.classList.toggle("is-cloud", nuvem);
    $(".sync__text", el).textContent = nuvem ? "Planilha Google conectada" : "Salvo neste navegador";
  }

  function atualizarUsuario() {
    const u = Store.usuario;
    if (!u) return;
    $("#meAvatar").textContent = iniciais(u.nome);
    $("#meNome").textContent = u.nome;
    $("#mePerfil").textContent = Store.modo === "sheets" ? (u.perfil === "admin" ? "Administrador" : "Equipe") : "Modo local";
  }

  function atualizarListaPublicos() {
    const publicos = [...new Set(Store.pacientes.map((p) => p.publico).filter(Boolean))].sort();
    $("#listaPublicos").innerHTML = publicos.map((p) => `<option value="${esc(p)}"></option>`).join("");
    return publicos;
  }

  // ---------------------------------------------------------
  // Cabeçalho da página
  // ---------------------------------------------------------
  function cabecalho(titulo, eyebrow = "", acoes = "") {
    $("#pageTitle").textContent = titulo;
    $("#pageEyebrow").innerHTML = eyebrow;
    $("#pageActions").innerHTML = acoes;
    document.title = titulo + " — Controle de Peso";
  }

  const ICON = {
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    scale: '<svg viewBox="0 0 24 24"><path d="M5 4h14v16H5z"/><path d="M9 9h6M9 13h6"/></svg>',
    ruler: '<svg viewBox="0 0 24 24"><path d="M3 17 17 3l4 4L7 21z"/><path d="m7 13 2 2M10 10l2 2M13 7l2 2"/></svg>',
    whats: '<svg viewBox="0 0 24 24"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19.2L4 20Z"/><path d="M9 9.5c.3 2.2 2.3 4.2 4.5 4.5l1.2-1.2 2 1-.4 1.6c-3.6.4-8-4-7.6-7.6L10.3 7l1 2L10.2 10"/></svg>',
    grafico: '<svg viewBox="0 0 24 24"><path d="M4 4v16h16"/><path d="m7 15 4-4 3 3 5-6"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
    exame: '<svg viewBox="0 0 24 24"><path d="M3 12h4l2-5 4 10 2-5h6"/></svg>',
    doc: '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
    pill: '<svg viewBox="0 0 24 24"><rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(-45 12 12)"/><path d="m9.5 9.5 5 5"/></svg>',
    olho: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
    olhoFechado: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  };

  // ---------------------------------------------------------
  // Tela: Painel
  // ---------------------------------------------------------
  function telaPainel() {
    cabecalho(
      "Painel",
      new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }),
      `<a href="#/resultados" class="btn btn--ghost">${ICON.grafico}<span class="btn--hide-sm">Resultados</span></a>
       <a href="#/registrar" class="btn btn--primary">${ICON.scale}Pesagem da semana</a>`
    );
    const view = $("#view");

    if (!Store.pacientes.length) {
      view.innerHTML = vazioInicial();
      return;
    }

    const ativos = Store.pacientes.filter((p) => p.ativo);
    const linhas = ativos.map((p) => ({ p, r: resumo(p) }));
    const totalPerdido = linhas.reduce((s, l) => s + (l.r.perdido > 0 ? l.r.perdido : 0), 0);
    const comPesagem = linhas.filter((l) => l.r.regsPeso.length);
    const mediaPct = comPesagem.length ? comPesagem.reduce((s, l) => s + l.r.perdidoPct, 0) / comPesagem.length : null;
    const pendentes = linhas.filter((l) => l.r.status.cls === "warn" || l.r.status.cls === "late").sort((a, b) => b.r.dias - a.r.dias);
    const comCintura = linhas.filter((l) => l.r.medidas.cintura.perdido != null);
    const mediaCintura = comCintura.length ? comCintura.reduce((s, l) => s + l.r.medidas.cintura.perdido, 0) / comCintura.length : null;
    const ranking = [...comPesagem].sort((a, b) => b.r.perdidoPct - a.r.perdidoPct).slice(0, 5);
    const recentes = [...Store.registros].sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm)).slice(0, 8);

    // Aplicações previstas até 7 dias à frente (inclui atrasadas)
    const limite = addDias(hoje(), 6);
    const aplicacoes = linhas
      .filter((l) => l.r.proximaAplicacao && l.r.proximaAplicacao <= limite)
      .sort((a, b) => a.r.proximaAplicacao.localeCompare(b.r.proximaAplicacao) || a.p.nome.localeCompare(b.p.nome, "pt-BR"));
    // Atenção clínica: dose há 4+ semanas sem ajuste e efeitos intensos recentes
    const revisar = linhas.filter((l) => l.r.revisarDose).sort((a, b) => b.r.semanasNaDose - a.r.semanasNaDose);
    const intensos = linhas.filter((l) => l.r.efeitoIntensoRecente).sort((a, b) => b.r.efeitoIntensoRecente.data.localeCompare(a.r.efeitoIntensoRecente.data));
    const comAlertas = linhas.filter((l) => l.r.alertas.length);
    // Conquistas dos últimos 21 dias e envios feitos pelos próprios pacientes (7 dias)
    const conquistas = linhas
      .flatMap(({ p, r }) => r.marcos.filter((m) => diasEntre(m.data, hoje()) <= 21).map((m) => ({ p, m })))
      .sort((a, b) => b.m.data.localeCompare(a.m.data));
    const enviados = Store.registros
      .filter((x) => x.origem === "paciente" && diasEntre(x.data, hoje()) <= 7)
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));

    // por público
    const grupos = {};
    linhas.forEach(({ p, r }) => {
      const g = p.publico || "Sem público";
      grupos[g] ||= { n: 0, kg: 0, pcts: [] };
      grupos[g].n++;
      if (r.perdido > 0) grupos[g].kg += r.perdido;
      if (r.regsPeso.length) grupos[g].pcts.push(r.perdidoPct);
    });

    view.innerHTML = `
      <section class="kpis">
        <div class="card kpi"><span>Pacientes ativos</span><b>${ativos.length}</b><small>${Store.pacientes.length} cadastrados no total</small></div>
        <div class="card kpi"><span>Peso total perdido</span><b>${nf1.format(totalPerdido)} kg</b><small>soma dos pacientes ativos</small></div>
        <div class="card kpi"><span>Perda média</span><b>${pct(mediaPct)}</b><small>do peso inicial</small></div>
        <div class="card kpi"><span>Cintura perdida (média)</span><b>${mediaCintura != null ? nf1.format(mediaCintura) + " cm" : "—"}</b><small>${comCintura.length ? comCintura.length + " paciente(s) com medidas" : "registre medidas corporais"}</small></div>
        <div class="card kpi"><span>Pesagens pendentes</span><b>${pendentes.length}</b><small>sem registro há mais de 7 dias</small></div>
      </section>

      <section class="grid-2">
        <div class="card">
          <div class="card__head"><div><h2>Aplicações desta semana</h2><p>Previsão: última aplicação registrada + 7 dias</p></div></div>
          <div class="card__body">
            ${aplicacoes.length ? `<div class="list">${aplicacoes.map(({ p, r }) => {
              const d = r.proximaAplicacao, atras = d < hoje(), ehHoje = d === hoje();
              return `<div class="list__item">
                <span class="dia ${atras ? "dia--atras" : ehHoje ? "dia--hoje" : ""}"><small>${atras ? "atrasada" : ehHoje ? "hoje" : diaSemana(d)}</small><b>${fmtCurta(d)}</b></span>
                <a class="grow" href="#/paciente/${esc(p.id)}"><b>${esc(p.nome)}</b><small>${mg(r.doseAtual)}${atras ? " · prevista há " + diasEntre(d, hoje()) + " dia(s)" : ""}</small></a>
                ${botaoWhats(p, "aplicacao", true)}
                <button class="btn btn--ghost btn--sm" data-action="registrar" data-id="${esc(p.id)}">Registrar</button>
              </div>`;
            }).join("")}</div>` : `<p class="muted">Nenhuma aplicação prevista para os próximos 7 dias.</p>`}
          </div>
        </div>

        <div class="card">
          <div class="card__head"><div><h2>Atenção clínica</h2><p>Para a equipe revisar com o médico responsável</p></div></div>
          <div class="card__body">
            ${revisar.length || intensos.length || comAlertas.length ? `<div class="list">
              ${comAlertas.map(({ p, r }) => `
                <a class="list__item" href="#/paciente/${esc(p.id)}">
                  <span class="avatar avatar--alerta">!</span>
                  <span class="grow"><b>${esc(p.nome)}</b><small>${esc(r.alertas.map((a) => a.txt).join(" · "))}</small></span>
                  ${r.alertas.slice(0, 1).map((a) => `<span class="badge badge--${a.cls}">${{ rapida: "Perda rápida", ganho: "Ganho", plato: "Platô", sumiu: "Sem registro", estoque: "Estoque" }[a.tipo]}</span>`).join("")}
                </a>`).join("")}
              ${intensos.map(({ p, r }) => `
                <a class="list__item" href="#/paciente/${esc(p.id)}">
                  <span class="avatar avatar--alerta">!</span>
                  <span class="grow"><b>${esc(p.nome)}</b><small>Efeito intenso em ${fmtData(r.efeitoIntensoRecente.data)}: ${esc(listaEfeitos(r.efeitoIntensoRecente).map(nomeEfeito).join(", "))}</small></span>
                  <span class="badge badge--late">Efeito intenso</span>
                </a>`).join("")}
              ${revisar.map(({ p, r }) => `
                <a class="list__item" href="#/paciente/${esc(p.id)}">
                  <span class="avatar">${ICON.pill}</span>
                  <span class="grow"><b>${esc(p.nome)}</b><small>${r.semanasNaDose} semanas em ${mg(r.doseAtual)} (desde ${fmtData(r.doseDesde)})</small></span>
                  <span class="badge badge--warn">Avaliar dose</span>
                </a>`).join("")}
            </div>` : `<p class="muted">Nada pendente: sem efeitos intensos, perdas rápidas, platôs, ganhos de peso ou doses paradas há 4+ semanas.</p>`}
          </div>
        </div>
      </section>

      <section class="grid-2">
        <div class="card">
          <div class="card__head"><div><h2>Conquistas recentes</h2><p>Marcos atingidos nos últimos 21 dias</p></div></div>
          <div class="card__body">
            ${conquistas.length ? `<div class="list">${conquistas.slice(0, 8).map(({ p, m }) => `
              <div class="list__item">
                <span class="medalha">${esc(m.curto)}</span>
                <a class="grow" href="#/paciente/${esc(p.id)}"><b>${esc(p.nome)}</b><small>Atingiu ${esc(m.txt)} em ${fmtData(m.data)}</small></a>
                ${botaoWhats(p, "parabens", false, m.id === "meta" ? "a sua meta de peso" : `${m.curto} de perda do seu peso inicial`, "Parabéns")}
              </div>`).join("")}</div>` : `<p class="muted">Nenhum marco novo nos últimos 21 dias. Os marcos são 5%, 10%, 15% e 20% de perda e a meta de peso.</p>`}
          </div>
        </div>

        <div class="card">
          <div class="card__head"><div><h2>Enviados pelos pacientes</h2><p>Registros recebidos pelo link pessoal (últimos 7 dias)</p></div></div>
          <div class="card__body">
            ${enviados.length ? `<div class="list">${enviados.slice(0, 8).map((reg) => {
              const p = Store.paciente(reg.pacienteId);
              if (!p) return "";
              return `<a class="list__item" href="#/paciente/${esc(p.id)}">
                <span class="dia"><small>${diaSemana(reg.data)}</small><b>${fmtCurta(reg.data)}</b></span>
                <span class="grow"><b>${esc(p.nome)}</b>${efeitosHtml(reg)}<small>${reg.doseMg != null ? mg(reg.doseMg) : ""}${reg.observacao ? (reg.doseMg != null ? " · " : "") + esc(reg.observacao) : ""}</small></span>
                <span class="num"><b>${reg.peso != null ? kg(reg.peso) : "—"}</b></span>
              </a>`;
            }).join("")}</div>` : `<p class="muted">Nenhum envio recente. Gere o link pessoal na ficha do paciente (botão <b>Link do paciente</b>) e mande pelo WhatsApp.</p>`}
          </div>
        </div>
      </section>

      <section class="grid-2">
        <div class="card">
          <div class="card__head"><div><h2>Pendentes de pesagem</h2><p>Ordenado por tempo sem registro</p></div></div>
          <div class="card__body">
            ${pendentes.length ? `<div class="list">${pendentes.slice(0, 8).map(({ p, r }) => `
              <div class="list__item">
                <span class="avatar">${esc(iniciais(p.nome))}</span>
                <a class="grow" href="#/paciente/${esc(p.id)}"><b>${esc(p.nome)}</b><small>${r.ultimaData ? "Última: " + fmtData(r.ultimaData) : "Sem pesagens desde o início"} · há ${r.dias} dias</small></a>
                ${badge(r.status)}
                ${botaoWhats(p, "pesagem", true)}
                <button class="btn btn--ghost btn--sm" data-action="registrar" data-id="${esc(p.id)}">Registrar</button>
              </div>`).join("")}</div>`
              : `<p class="muted">Tudo em dia! Nenhum paciente ativo está sem pesagem nesta semana. ✅</p>`}
          </div>
        </div>

        <div class="card">
          <div class="card__head"><div><h2>Maiores perdas</h2><p>% do peso inicial</p></div></div>
          <div class="card__body">
            ${ranking.length ? `<div class="list">${ranking.map(({ p, r }) => `
              <a class="list__item" href="#/paciente/${esc(p.id)}">
                <span class="avatar">${esc(iniciais(p.nome))}</span>
                <span class="grow"><b>${esc(p.nome)}</b><small>${kg(p.pesoInicial)} → ${kg(r.pesoAtual)}</small></span>
                <span class="num">${perdaHtml(r.perdidoPct, "%")}</span>
              </a>`).join("")}</div>` : `<p class="muted">Ainda não há pesagens registradas.</p>`}
          </div>
        </div>
      </section>

      <section class="grid-2">
        <div class="card">
          <div class="card__head"><div><h2>Últimas pesagens</h2></div><a href="#/pacientes" class="btn btn--ghost btn--sm">Ver pacientes</a></div>
          <div class="card__body">
            ${recentes.length ? `<div class="list">${recentes.map((reg) => {
              const p = Store.paciente(reg.pacienteId);
              if (!p) return "";
              return `<a class="list__item" href="#/paciente/${esc(p.id)}">
                <span class="avatar">${esc(iniciais(p.nome))}</span>
                <span class="grow"><b>${esc(p.nome)}</b><small>${fmtData(reg.data)} · ${reg.peso != null ? mg(reg.doseMg) : "só medidas"}</small></span>
                <span class="num"><b>${reg.peso != null ? kg(reg.peso) : cm(reg.cintura)}</b></span>
              </a>`;
            }).join("")}</div>` : `<p class="muted">Nenhuma pesagem ainda.</p>`}
          </div>
        </div>

        <div class="card">
          <div class="card__head"><div><h2>Por público</h2><p>Somente pacientes ativos</p></div></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Público</th><th class="r">Pacientes</th><th class="r">Perdido</th><th class="r">Média</th></tr></thead>
              <tbody>${Object.entries(grupos).sort((a, b) => b[1].n - a[1].n).map(([g, v]) => `
                <tr><td>${esc(g)}</td><td class="r num">${v.n}</td><td class="r num">${nf1.format(v.kg)} kg</td>
                <td class="r num">${v.pcts.length ? pct(v.pcts.reduce((a, b) => a + b, 0) / v.pcts.length) : "—"}</td></tr>`).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </section>`;
  }

  function vazioInicial() {
    return `<div class="card empty">
      <div class="empty__icon">⚖️</div>
      <h3>Nenhum paciente cadastrado</h3>
      <p>Cadastre o primeiro paciente com data de início, peso inicial e dose. Depois é só registrar as pesagens semanais.</p>
      <div class="row">
        <button class="btn btn--primary" data-action="novo-paciente">${ICON.plus}Cadastrar paciente</button>
        ${Store.modo === "local" ? `<button class="btn btn--ghost" data-action="exemplo">Carregar dados de exemplo</button>` : ""}
      </div>
    </div>`;
  }

  // ---------------------------------------------------------
  // Tela: Pacientes
  // ---------------------------------------------------------
  const filtro = { busca: "", publico: "", status: "ativos", ordem: "nome", responsavel: "" };

  // Admin (modo planilha) vê todos os pacientes e de quem cada um é
  const ehAdminNuvem = () => Store.modo === "sheets" && !!Store.usuario && Store.usuario.perfil === "admin";
  function nomeResponsavel(id) {
    if (!id) return "Sem responsável";
    const u = usuariosCache.find((x) => x.id === id);
    return u ? u.nome : "Usuário removido";
  }

  function telaPacientes() {
    cabecalho("Pacientes", "", `<button class="btn btn--primary btn--hide-sm" data-action="novo-paciente">${ICON.plus}Novo paciente</button>`);
    const view = $("#view");
    if (!Store.pacientes.length) { view.innerHTML = vazioInicial(); return; }

    const publicos = atualizarListaPublicos();
    view.innerHTML = `
      <div class="filters">
        <label class="search">${ICON.search}<input class="input" type="search" id="fBusca" placeholder="Buscar por nome ou telefone" value="${esc(filtro.busca)}" aria-label="Buscar paciente" /></label>
        <select id="fPublico" aria-label="Filtrar por público">
          <option value="">Todos os públicos</option>
          ${publicos.map((p) => `<option ${p === filtro.publico ? "selected" : ""}>${esc(p)}</option>`).join("")}
        </select>
        <select id="fStatus" aria-label="Filtrar por situação">
          <option value="ativos">Ativos</option>
          <option value="pendentes">Pendentes / atrasados</option>
          <option value="inativos">Inativos</option>
          <option value="todos">Todos</option>
        </select>
        <select id="fOrdem" aria-label="Ordenar">
          <option value="nome">Ordem: nome</option>
          <option value="perda">Ordem: maior perda</option>
          <option value="ultima">Ordem: pesagem mais antiga</option>
          <option value="inicio">Ordem: início mais recente</option>
        </select>
        ${ehAdminNuvem() ? `
        <select id="fResp" aria-label="Filtrar por responsável">
          <option value="">Todos os responsáveis</option>
          ${[...usuariosCache].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((u) => `<option value="${esc(u.id)}" ${u.id === filtro.responsavel ? "selected" : ""}>${esc(u.nome)}</option>`).join("")}
          <option value="__sem" ${filtro.responsavel === "__sem" ? "selected" : ""}>Sem responsável</option>
        </select>` : ""}
      </div>
      <div class="card" id="listaPacientes"></div>`;

    $("#fStatus").value = filtro.status;
    $("#fOrdem").value = filtro.ordem;
    $("#fBusca").addEventListener("input", debounce((e) => { filtro.busca = e.target.value; listaPacientes(); }));
    ["fPublico", "fStatus", "fOrdem", "fResp"].filter((id) => $("#" + id)).forEach((id) =>
      $("#" + id).addEventListener("change", (e) => {
        filtro[{ fPublico: "publico", fStatus: "status", fOrdem: "ordem", fResp: "responsavel" }[id]] = e.target.value;
        listaPacientes();
      })
    );
    listaPacientes();
  }

  function listaPacientes() {
    const termo = filtro.busca.trim().toLowerCase();
    let linhas = Store.pacientes.map((p) => ({ p, r: resumo(p) })).filter(({ p, r }) => {
      if (termo && !(p.nome.toLowerCase().includes(termo) || p.telefone.replace(/\D/g, "").includes(termo.replace(/\D/g, "") || "§"))) return false;
      if (filtro.publico && p.publico !== filtro.publico) return false;
      if (ehAdminNuvem() && filtro.responsavel) {
        const semDono = !p.responsavelId || !usuariosCache.some((u) => u.id === p.responsavelId);
        if (filtro.responsavel === "__sem" ? !semDono : p.responsavelId !== filtro.responsavel) return false;
      }
      if (filtro.status === "ativos" && !p.ativo) return false;
      if (filtro.status === "inativos" && p.ativo) return false;
      if (filtro.status === "pendentes" && !["warn", "late"].includes(r.status.cls)) return false;
      return true;
    });

    const ord = {
      nome: (a, b) => a.p.nome.localeCompare(b.p.nome, "pt-BR"),
      perda: (a, b) => (b.r.perdidoPct ?? -999) - (a.r.perdidoPct ?? -999),
      ultima: (a, b) => b.r.dias - a.r.dias,
      inicio: (a, b) => b.p.dataInicio.localeCompare(a.p.dataInicio),
    };
    linhas.sort(ord[filtro.ordem]);

    const admin = ehAdminNuvem();
    const el = $("#listaPacientes");
    if (!linhas.length) {
      el.innerHTML = `<div class="empty"><h3>Nenhum paciente encontrado</h3><p>Ajuste a busca ou os filtros.</p></div>`;
      return;
    }

    el.innerHTML = `
      <div class="table-wrap">
        <table class="table-cards">
          <thead><tr>
            <th>Paciente</th><th>Início</th><th class="r">Peso inicial</th><th class="r">Peso atual</th>
            <th class="r">Perdido</th><th class="r">Cintura</th><th class="r">Dose atual</th><th>Última pesagem</th><th>Situação</th>
          </tr></thead>
          <tbody>
            ${linhas.map(({ p, r }) => `
              <tr class="clickable" data-href="#/paciente/${esc(p.id)}" tabindex="0">
                <td class="c-full"><div class="person"><span class="avatar">${esc(iniciais(p.nome))}</span><div><b>${esc(p.nome)}</b><small>${p.publico ? esc(p.publico) : "—"}${p.telefone ? " · " + esc(p.telefone) : ""}${admin ? " · Resp.: " + esc(nomeResponsavel(p.responsavelId)) : ""}</small></div></div></td>
                <td data-label="Início" class="num">${fmtData(p.dataInicio)}<br><small class="muted">${r.semanas} sem.</small></td>
                <td data-label="Peso inicial" class="r num">${kg(p.pesoInicial)}</td>
                <td data-label="Peso atual" class="r num"><b>${kg(r.pesoAtual)}</b></td>
                <td data-label="Perdido" class="r num">${perdaHtml(r.perdido)}<br><small class="muted">${pct(r.perdidoPct)}</small></td>
                <td data-label="Cintura" class="r num">${r.medidas.cintura.perdido != null ? perdaHtml(r.medidas.cintura.perdido, " cm") : "—"}<br><small class="muted">${r.medidas.cintura.atual != null ? cm(r.medidas.cintura.atual) : ""}</small></td>
                <td data-label="Dose atual" class="r num">${mg(r.doseAtual)}</td>
                <td data-label="Última pesagem" class="num">${fmtData(r.ultimaData)}</td>
                <td data-label="Situação">${badge(r.status)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>`;
  }

  // ---------------------------------------------------------
  // Tela: Detalhe do paciente
  // ---------------------------------------------------------
  let graficoAtual = null;

  function telaPaciente(id) {
    const p = Store.paciente(id);
    if (!p) {
      cabecalho("Paciente não encontrado", `<a href="#/pacientes">← Pacientes</a>`);
      $("#view").innerHTML = `<div class="card empty"><h3>Esse paciente não existe mais.</h3><a class="btn btn--ghost" href="#/pacientes">Voltar</a></div>`;
      return;
    }
    const r = resumo(p);

    cabecalho(
      p.nome,
      `<a href="#/pacientes">← Pacientes</a>${p.publico ? " · " + esc(p.publico) : ""}${ehAdminNuvem() ? " · Responsável: " + esc(nomeResponsavel(p.responsavelId)) : ""}`,
      `<button class="btn btn--primary" data-action="registrar" data-id="${esc(p.id)}">${ICON.scale}Registrar pesagem</button>
       <button class="btn btn--ghost btn--hide-sm" data-action="registrar-medidas" data-id="${esc(p.id)}">${ICON.ruler}Medidas</button>
       ${botaoWhats(p, "pesagem", true)}
       ${Store.modo === "sheets" ? `<button class="btn btn--ghost" data-action="link-paciente" data-id="${esc(p.id)}" title="Link para o paciente enviar o próprio peso">${ICON.link}<span class="btn--hide-sm">Link do paciente</span></button>` : ""}
       <a class="btn btn--ghost" href="#/relatorio/${esc(p.id)}" title="Relatório para imprimir ou salvar em PDF">${ICON.doc}<span class="btn--hide-sm">Relatório</span></a>
       <button class="btn btn--ghost" data-action="editar-paciente" data-id="${esc(p.id)}">${ICON.edit}<span class="btn--hide-sm">Editar</span></button>
       <button class="icon-btn" data-action="excluir-paciente" data-id="${esc(p.id)}" aria-label="Excluir paciente" title="Excluir paciente">${ICON.trash}</button>`
    );

    const pontos = [{ data: p.dataInicio, peso: p.pesoInicial, dose: p.doseInicial, inicio: true }]
      .concat(r.regsPeso.map((x) => ({ data: x.data, peso: x.peso, dose: x.doseMg })))
      .filter((x) => x.data && x.peso != null);

    // Histórico (mais recente primeiro), com variação semanal e total
    const hist = r.regsPeso.map((reg, i) => {
      const ant = i > 0 ? r.regsPeso[i - 1].peso : p.pesoInicial;
      return { reg, variacao: ant - reg.peso, total: p.pesoInicial - reg.peso, semana: Math.round(diasEntre(p.dataInicio, reg.data) / 7) };
    }).reverse();

    // Medidas corporais
    const cint = r.medidas.cintura;
    const histMed = r.regs.filter((x) => MEDIDAS.some(({ k }) => x[k] != null)).reverse();
    const pontosCintura = (p.cinturaInicial != null ? [{ data: p.dataInicio, peso: p.cinturaInicial, inicio: true }] : [])
      .concat(r.regs.filter((x) => x.cintura != null).map((x) => ({ data: x.data, peso: x.cintura })))
      .filter((x) => x.data);
    const iniciaisMed = MEDIDAS.filter(({ k }) => p[k + "Inicial"] != null);

    const cardMedidas = `
      <section class="card">
        <div class="card__head"><div><h2>Medidas corporais</h2><p>Em centímetros, comparadas ao início do tratamento</p></div>
          <button class="btn btn--ghost btn--sm" data-action="registrar-medidas" data-id="${esc(p.id)}">${ICON.plus}Registrar medidas</button></div>
        <div class="card__body stack">
          ${!r.temMedidas ? `<p class="muted">Nenhuma medida registrada. Informe as medidas iniciais em <b>Editar → Medidas iniciais</b> e, a cada pesagem, use a aba <b>Medidas corporais</b>.</p>` : `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Medida</th><th class="r">Inicial</th><th class="r">Atual</th><th class="r">Diferença</th></tr></thead>
              <tbody>${MEDIDAS.filter(({ k }) => r.medidas[k].inicial != null).map(({ k, nome }) => {
                const md = r.medidas[k];
                return `<tr><td><b>${nome}</b></td><td class="r num">${cm(md.inicial)}</td>
                  <td class="r num">${cm(md.atual)}${md.dataAtual ? `<br><small class="muted">${fmtData(md.dataAtual)}</small>` : ""}</td>
                  <td class="r num">${md.perdido != null ? perdaHtml(md.perdido, " cm") : '<span class="muted">—</span>'}</td></tr>`;
              }).join("")}</tbody>
            </table>
          </div>
          <div>
            <h3 style="font-size:14px;margin-bottom:8px">Evolução da cintura</h3>
            <div class="chart" id="graficoCintura"></div>
          </div>
          ${histMed.length || iniciaisMed.length ? `
          <div class="table-wrap" style="margin:0 -20px">
            <table class="table-cards">
              <thead><tr><th>Data</th>${MEDIDAS.map(({ nome }) => `<th class="r">${nome}</th>`).join("")}<th></th></tr></thead>
              <tbody>
                ${histMed.map((reg) => `<tr>
                  <td data-label="Data" class="num c-full"><b>${fmtData(reg.data)}</b></td>
                  ${MEDIDAS.map(({ k, nome }) => `<td data-label="${nome}" class="r num">${cm(reg[k])}</td>`).join("")}
                  <td class="r"><button class="icon-btn" data-action="editar-registro" data-aba="medidas" data-id="${esc(reg.id)}" aria-label="Editar medidas de ${fmtData(reg.data)}">${ICON.edit}</button></td>
                </tr>`).join("")}
                ${iniciaisMed.length ? `<tr>
                  <td data-label="Data" class="num c-full">${fmtData(p.dataInicio)} <span class="tag">Início</span></td>
                  ${MEDIDAS.map(({ k, nome }) => `<td data-label="${nome}" class="r num">${cm(p[k + "Inicial"])}</td>`).join("")}
                  <td class="r"><button class="icon-btn" data-action="editar-paciente" data-aba="medidas" data-id="${esc(p.id)}" aria-label="Editar medidas iniciais">${ICON.edit}</button></td>
                </tr>` : ""}
              </tbody>
            </table>
          </div>` : ""}`}
        </div>
      </section>`;

    $("#view").innerHTML = `
      <section class="profile">
        <div><span>Início</span><b class="num">${fmtData(p.dataInicio)}</b><small>${r.semanas} semanas de acompanhamento</small></div>
        <div><span>Peso inicial</span><b>${kg(p.pesoInicial)}</b><small>dose inicial ${mg(p.doseInicial)}</small></div>
        <div><span>Peso atual</span><b>${kg(r.pesoAtual)}</b><small>${r.ultimaData ? "em " + fmtData(r.ultimaData) : "sem pesagens"}</small><div class="mt-4">${badge(r.status)}</div></div>
        <div><span>Peso perdido</span><b>${perdaHtml(r.perdido)}</b><small>${pct(r.perdidoPct)} do peso inicial</small></div>
        <div><span>Cintura</span><b>${cint.perdido != null ? perdaHtml(cint.perdido, " cm") : cm(cint.atual)}</b>
          <small>${cint.atual != null ? (cint.perdido != null ? "atual " + cm(cint.atual) + " · início " + cm(cint.inicial) : "medida inicial") : "sem medidas"}</small></div>
        <div><span>Dose atual</span><b>${mg(r.doseAtual)}</b>
          <small>${r.doseAtual != null ? `há ${r.semanasNaDose} semana(s) nesta dose` : "sem dose registrada"}${r.proximaAplicacao && p.ativo ? ` · próxima aplicação ${fmtData(r.proximaAplicacao)}` : ""}</small>
          ${r.revisarDose ? `<div class="mt-4"><span class="badge badge--warn" title="Lembrete para a equipe revisar com o médico responsável">Avaliar ajuste de dose</span></div>` : ""}</div>
        <div><span>${p.pesoMeta ? "Meta" : "IMC"}</span>
          ${p.pesoMeta
            ? `<b>${kg(p.pesoMeta)}</b><small>${r.metaProg != null ? Math.round(r.metaProg * 100) + "% do caminho" : "—"}</small>${r.metaProg != null ? `<div class="progress" role="progressbar" aria-valuenow="${Math.round(r.metaProg * 100)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${r.metaProg * 100}%"></i></div>` : ""}`
            : `<b class="num">${r.imc ? nf1.format(r.imc) : "—"}</b><small>${r.imc ? "kg/m²" : "informe a altura"}</small>`}
        </div>
      </section>

      ${faixaAlertas(p, r)}

      <section class="card">
        <div class="card__head"><div><h2>Evolução do peso</h2><p>Peso em kg por data de pesagem${p.pesoMeta ? " · linha tracejada = meta" : ""}</p></div></div>
        <div class="card__body"><div class="chart" id="grafico"></div></div>
      </section>

      ${cardEstoque(p, r)}

      ${cardMedidas}

      ${cardEfeitos(p, r)}

      ${cardVitais(p, r)}

      <section class="card">
        <div class="card__head"><div><h2>Histórico de pesagens</h2><p>${r.regsPeso.length} pesagem(ns)</p></div>
          <button class="btn btn--ghost btn--sm" data-action="registrar" data-id="${esc(p.id)}">${ICON.plus}Adicionar</button></div>
        <div class="card__body" style="padding:12px 0 0">
          <div class="table-wrap">
            <table class="table-cards">
              <thead><tr><th>Data</th><th>Semana</th><th class="r">Peso</th><th class="r">Variação</th><th class="r">Total perdido</th><th class="r">Cintura</th><th class="r">Dose</th><th>Efeitos / observação</th><th></th></tr></thead>
              <tbody>
                ${hist.map(({ reg, variacao, total, semana }) => `
                  <tr>
                    <td data-label="Data" class="num"><b>${fmtData(reg.data)}</b>${reg.origem === "paciente" ? '<br><span class="tag tag--paciente">enviado pelo paciente</span>' : ""}</td>
                    <td data-label="Semana" class="num">Sem. ${semana}</td>
                    <td data-label="Peso" class="r num"><b>${kg(reg.peso)}</b></td>
                    <td data-label="Variação" class="r num">${perdaHtml(variacao)}</td>
                    <td data-label="Total perdido" class="r num">${perdaHtml(total)}</td>
                    <td data-label="Cintura" class="r num">${cm(reg.cintura)}</td>
                    <td data-label="Dose" class="r num">${mg(reg.doseMg)}</td>
                    <td data-label="Efeitos / observação" class="c-full">${efeitosHtml(reg)}${reg.observacao ? esc(reg.observacao) : efeitosHtml(reg) ? "" : '<span class="muted">—</span>'}</td>
                    <td class="r c-full" style="white-space:nowrap">
                      <button class="icon-btn" data-action="editar-registro" data-id="${esc(reg.id)}" aria-label="Editar pesagem de ${fmtData(reg.data)}">${ICON.edit}</button>
                      <button class="icon-btn" data-action="excluir-registro" data-id="${esc(reg.id)}" aria-label="Excluir pesagem de ${fmtData(reg.data)}">${ICON.trash}</button>
                    </td>
                  </tr>`).join("")}
                <tr>
                  <td data-label="Data" class="num">${fmtData(p.dataInicio)}</td>
                  <td data-label="Semana"><span class="tag">Início</span></td>
                  <td data-label="Peso" class="r num"><b>${kg(p.pesoInicial)}</b></td>
                  <td data-label="Variação" class="r c-hide">—</td><td data-label="Total perdido" class="r c-hide">—</td>
                  <td data-label="Cintura" class="r num">${cm(p.cinturaInicial)}</td>
                  <td data-label="Dose" class="r num">${mg(p.doseInicial)}</td>
                  <td class="c-hide"></td><td class="c-hide"></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section class="card"><div class="card__head"><h2>Informações</h2></div>
        <div class="card__body stack">
          <p>${p.consentimento
            ? `<span class="badge badge--ok">Consentimento LGPD</span> <span class="muted">registrado em ${fmtData(p.consentimentoData)}${p.consentimentoPor ? " por " + esc(p.consentimentoPor) : ""}</span>`
            : `<span class="badge badge--warn">Sem consentimento LGPD</span> <span class="muted">Peça a autorização ao paciente e marque em <b>Editar</b>.</span>`}</p>
          ${Store.modo === "sheets" ? `<p><span class="muted">Link do paciente:</span> ${linkAtivo(p) ? `ativo até ${fmtData(p.linkExpira)}` : "não gerado ou vencido"}</p>` : ""}
          ${p.telefone ? `<p><span class="muted">Telefone:</span> ${esc(p.telefone)}</p>` : ""}
          ${p.altura ? `<p><span class="muted">Altura:</span> ${p.altura} cm${r.imc ? ` · <span class="muted">IMC atual:</span> ${nf1.format(r.imc)}` : ""}</p>` : ""}
          ${p.observacoes ? `<p style="white-space:pre-wrap">${esc(p.observacoes)}</p>` : ""}
        </div></section>`;

    graficoAtual = () => {
      desenharGrafico($("#grafico"), pontos, p.pesoMeta, "kg");
      desenharGrafico($("#graficoCintura"), pontosCintura, null, "cm");
    };
    graficoAtual();
  }

  // Quadro de efeitos colaterais (ficha e relatório)
  function cardEfeitos(p, r, paraRelatorio = false) {
    const total = r.regs.length;
    const contagem = Object.entries(r.contagemEfeitos).sort((a, b) => b[1] - a[1]);
    const recentes = [...r.regsEfeitos].reverse().slice(0, paraRelatorio ? 12 : 6);
    return `
      <section class="card">
        <div class="card__head"><div><h2>Efeitos colaterais e adesão</h2><p>Relatados nas aplicações${total ? ` · ${r.regsEfeitos.length} de ${total} registro(s) com algum efeito` : ""}</p></div>
          ${paraRelatorio ? "" : `<button class="btn btn--ghost btn--sm" data-action="registrar-efeitos" data-id="${esc(p.id)}">${ICON.plus}Registrar efeitos</button>`}</div>
        <div class="card__body stack">
          ${!contagem.length ? `<p class="muted">Nenhum efeito registrado. Ao registrar a pesagem, use a aba <b>Efeitos</b> para anotar o que o paciente relatou.</p>` : `
          <div class="barras">${contagem.map(([k, n]) => `
            <div class="barra"><span>${esc(nomeEfeito(k))}</span><div class="barra__trilho"><i style="width:${Math.round((n / Math.max(total, 1)) * 100)}%"></i></div><b class="num">${n}×</b></div>`).join("")}
          </div>
          <div class="list">${recentes.map((x) => `
            <div class="list__item">
              <span class="dia"><small>${diaSemana(x.data)}</small><b>${fmtCurta(x.data)}</b></span>
              <span class="grow">${efeitosHtml(x)}<small>${x.doseMg != null ? mg(x.doseMg) : ""}${x.observacao ? (x.doseMg != null ? " · " : "") + esc(x.observacao) : ""}</small></span>
              ${paraRelatorio ? "" : `<button class="icon-btn" data-action="editar-registro" data-aba="efeitos" data-id="${esc(x.id)}" aria-label="Editar efeitos de ${fmtData(x.data)}">${ICON.edit}</button>`}
            </div>`).join("")}</div>`}
        </div>
      </section>`;
  }

  // Estoque de medicação (ficha e relatório)
  function cardEstoque(p, r, paraRelatorio = false) {
    const e = r.estoque;
    if (paraRelatorio && !e) return "";
    const compras = Store.comprasDe(p.id);
    const usoPct = e && e.totalMg ? Math.max(0, Math.min(100, (e.usadoMg / e.totalMg) * 100)) : 0;
    const rendimento = e ? DOSES.filter((d) => d <= e.mgPorFrasco) : [];
    return `
      <section class="card">
        <div class="card__head"><div><h2>Estoque de medicação</h2><p>Frascos-ampola adquiridos × doses aplicadas desde a primeira compra</p></div>
          ${paraRelatorio ? "" : `<button class="btn btn--ghost btn--sm" data-action="registrar-compra" data-id="${esc(p.id)}">${ICON.plus}Registrar compra</button>`}</div>
        <div class="card__body stack">
          ${!e ? `<p class="muted">Nenhuma compra registrada. Informe quantos frascos-ampola o paciente adquiriu e quantos mg tem cada frasco: o sistema desconta as doses aplicadas e mostra quantas ainda restam.</p>` : `
          <div class="estoque">
            <div><span>Adquirido</span><b>${e.frascos} frasco${e.frascos === 1 ? "" : "s"}</b><small>${mg(e.totalMg)} no total</small></div>
            <div><span>Já aplicado</span><b>${mg(e.usadoMg)}</b><small>${e.aplicacoes} aplicação(ões) desde ${fmtData(e.inicio)}${e.contaInicial ? ", incluindo a dose inicial" : ""}</small></div>
            <div><span>Saldo</span><b class="${e.saldoMg <= 0 ? "gain" : ""}">${e.saldoMg < 0 ? "−" + mg(-e.saldoMg) : mg(e.saldoMg)}</b>
              <small>${e.saldoMg <= 0 ? "sem medicação" : [e.frascosFechados ? `${e.frascosFechados} frasco(s) fechado(s)` : "", e.abertoMg ? `${mg(e.abertoMg)} no frasco aberto` : ""].filter(Boolean).join(" + ")}</small></div>
            <div class="estoque__destaque ${e.dose && e.dosesRestantes <= 1 ? "estoque__destaque--alerta" : ""}"><span>Doses restantes</span><b>${e.dose ? e.dosesRestantes : "—"}</b>
              <small>${e.dose ? "de " + mg(e.dose) + (e.sobraMg > 0 ? ` · sobram ${mg(e.sobraMg)}` : "") : "informe a dose aplicada"}</small></div>
          </div>
          <div class="progress" role="progressbar" aria-label="Medicação já aplicada" aria-valuenow="${Math.round(usoPct)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${usoPct}%"></i></div>
          <p>${e.ultimaDosePrevista ? `Com o estoque atual, a <b>última dose</b> prevista é em <b>${fmtData(e.ultimaDosePrevista)}</b>.`
            : e.dose ? `<b class="gain">Não há medicação suficiente para a próxima dose.</b>` : ""}
            ${!paraRelatorio && e.dose && e.dosesRestantes <= 1 ? botaoWhats(p, "estoque", false, String(e.dosesRestantes), "Avisar sobre reposição") : ""}</p>

          <div class="grid-2 grid-2--igual">
            <div>
              <h3 class="subtitulo">Rendimento de um frasco de ${mg(e.mgPorFrasco)}</h3>
              <div class="table-wrap"><table>
                <thead><tr><th>Dose</th><th class="r">Doses por frasco</th><th class="r">Sobra</th></tr></thead>
                <tbody>${rendimento.map((d) => {
                  const n = Math.floor(e.mgPorFrasco / d + 1e-9), sobra = Math.round((e.mgPorFrasco - n * d) * 100) / 100;
                  return `<tr class="${d === e.dose ? "linha-atual" : ""}"><td>${mg(d)}${d === e.dose ? ' <span class="tag">atual</span>' : ""}</td><td class="r num"><b>${n}</b></td><td class="r num">${sobra ? mg(sobra) : "—"}</td></tr>`;
                }).join("")}</tbody>
              </table></div>
            </div>
            <div>
              <h3 class="subtitulo">Compras</h3>
              <div class="list">${[...compras].reverse().map((c) => `
                <div class="list__item">
                  <span class="dia"><small>${c.data.slice(0, 4)}</small><b>${fmtCurta(c.data)}</b></span>
                  <span class="grow"><b>${c.frascos} × ${mg(c.mgPorFrasco)} = ${mg(c.frascos * c.mgPorFrasco)}</b><small>${c.observacao ? esc(c.observacao) : "frasco-ampola"}</small></span>
                  ${paraRelatorio ? "" : `<button class="icon-btn" data-action="editar-compra" data-id="${esc(c.id)}" aria-label="Editar compra de ${fmtData(c.data)}">${ICON.edit}</button>
                  <button class="icon-btn" data-action="excluir-compra" data-id="${esc(c.id)}" aria-label="Excluir compra de ${fmtData(c.data)}">${ICON.trash}</button>`}
                </div>`).join("")}</div>
            </div>
          </div>`}
        </div>
      </section>`;
  }

  // Janela: registrar/editar compra de frascos-ampola
  function abrirCompra({ pacienteId = "", compraId = "" } = {}) {
    const f = $("#formCompra");
    f.reset();
    $$(".f", f).forEach((x) => x.classList.remove("is-invalid"));
    const c = compraId ? Store.compras.find((x) => x.id === compraId) : null;
    const pid = c ? c.pacienteId : pacienteId;
    const anteriores = Store.comprasDe(pid);
    f.elements.id.value = c ? c.id : "";
    f.elements.pacienteId.value = pid;
    // 1ª compra: sugere a data de início do tratamento (para a dose inicial entrar na conta)
    const pac = Store.paciente(pid);
    const dataSugerida = !anteriores.length && pac && pac.dataInicio && pac.dataInicio < hoje() ? pac.dataInicio : hoje();
    f.elements.data.value = isoParaBr(c ? c.data : dataSugerida);
    f.elements.frascos.value = c ? c.frascos : 1;
    f.elements.mgPorFrasco.value = c ? c.mgPorFrasco : anteriores.length ? anteriores[anteriores.length - 1].mgPorFrasco : 15;
    f.elements.observacao.value = c ? c.observacao : "";
    $("#dlgCompraTitle").textContent = (c ? "Editar compra" : "Registrar compra") + " — " + ((Store.paciente(pid) || {}).nome || "");
    dicaCompra();
    $("#dlgCompra").showModal();
    setTimeout(() => f.elements.frascos.focus(), 50);
  }

  function dicaCompra() {
    const f = $("#formCompra");
    const n = Number(f.elements.frascos.value), m = Number(f.elements.mgPorFrasco.value);
    const p = Store.paciente(f.elements.pacienteId.value);
    const dose = p ? resumo(p).doseAtual : null;
    if (!(n > 0 && m > 0)) { $("#compraHint").textContent = ""; return; }
    const total = n * m;
    $("#compraHint").innerHTML = `Total: <b>${mg(total)}</b>` +
      (dose > 0 ? ` · rende <b>${Math.floor(total / dose + 1e-9)} dose(s) de ${mg(dose)}</b> (dose atual do paciente)` : "") +
      ` · cada frasco rende ${DOSES.filter((d) => d <= m).map((d) => `${Math.floor(m / d + 1e-9)}× ${nfDose.format(d)}`).join(", ")} mg`;
  }
  $("#formCompra").addEventListener("input", dicaCompra);

  $("#formCompra").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const el = f.elements;
    $$(".f", f).forEach((x) => x.classList.remove("is-invalid"));
    const dataIso = brParaIso(el.data.value);
    const frascos = Number(el.frascos.value), mgF = Number(String(el.mgPorFrasco.value).replace(",", "."));
    const marcar = (n) => el[n].closest(".f").classList.add("is-invalid");
    if (!dataIso) { marcar("data"); toast("Data inválida. Use dd/mm/aaaa.", "error"); return; }
    if (!(Number.isInteger(frascos) && frascos >= 1 && frascos <= 100)) { marcar("frascos"); toast("Informe a quantidade de frascos (1 a 100).", "error"); return; }
    if (!(mgF > 0 && mgF <= 200)) { marcar("mgPorFrasco"); toast("Informe quantos mg tem cada frasco.", "error"); return; }
    try {
      await executar(() => Store.salvarCompra({
        id: el.id.value || undefined, pacienteId: el.pacienteId.value, data: dataIso,
        frascos, mgPorFrasco: mgF, observacao: el.observacao.value.trim(),
      }), "Compra registrada");
    } catch { return; }
    $("#dlgCompra").close();
    render();
  });

  // Faixa de alertas clínicos e conquistas (ficha)
  function faixaAlertas(p, r) {
    if (!r.alertas.length && !r.marcos.length) return "";
    const ultimo = r.marcos[r.marcos.length - 1];
    return `<section class="faixa">
      ${r.alertas.map((a) => `<span class="badge badge--${a.cls}">${esc(a.txt)}</span>`).join("")}
      ${r.marcos.map((m) => `<span class="medalha medalha--sm" title="Atingiu ${esc(m.txt)} em ${fmtData(m.data)}">${esc(m.curto)} <small>${fmtCurta(m.data)}</small></span>`).join("")}
      ${ultimo ? botaoWhats(p, "parabens", false, ultimo.id === "meta" ? "a sua meta de peso" : `${ultimo.curto} de perda do seu peso inicial`, "Enviar parabéns") : ""}
    </section>`;
  }

  // Exames e sinais vitais (ficha e relatório)
  function cardVitais(p, r, paraRelatorio = false) {
    const usados = VITAIS.filter(({ k }) => r.vitais[k].n);
    if (paraRelatorio && !usados.length) return "";
    const lista = [...r.regsVitais].reverse();
    return `
      <section class="card">
        <div class="card__head"><div><h2>Exames e sinais vitais</h2><p>Primeiro × último valor registrado</p></div>
          ${paraRelatorio ? "" : `<button class="btn btn--ghost btn--sm" data-action="registrar-exames" data-id="${esc(p.id)}">${ICON.plus}Registrar exames</button>`}</div>
        <div class="card__body stack">
          ${!usados.length ? `<p class="muted">Nenhum exame registrado. Use a aba <b>Exames</b> ao registrar: pressão, glicemia, HbA1c, colesterol e triglicerídeos.</p>` : `
          <div class="table-wrap"><table>
            <thead><tr><th>Exame</th><th class="r">Primeiro</th><th class="r">Último</th><th class="r">Diferença</th></tr></thead>
            <tbody>${usados.map(({ k, nome, un }) => {
              const v = r.vitais[k];
              const dif = v.n > 1 && v.primeiro != null && v.atual != null ? v.atual - v.primeiro : null;
              return `<tr><td>${nome}</td><td class="r num">${fmtVital(k, v.primeiro)}</td>
                <td class="r num">${fmtVital(k, v.atual)}${v.data ? `<br><small class="muted">${fmtData(v.data)}</small>` : ""}</td>
                <td class="r num">${dif == null ? "—" : `<span class="${dif < 0 ? "loss" : dif > 0 ? "gain" : "muted"}">${dif > 0 ? "+" : dif < 0 ? "−" : ""}${k === "hba1c" ? nf1.format(Math.abs(dif)) : Math.round(Math.abs(dif))} ${un}</span>`}</td></tr>`;
            }).join("")}</tbody>
          </table></div>
          <div class="table-wrap" style="margin:0 -20px"><table class="table-cards">
            <thead><tr><th>Data</th><th class="r">Pressão</th><th class="r">Glicemia</th><th class="r">HbA1c</th><th class="r">Colesterol</th><th class="r">Triglic.</th>${paraRelatorio ? "" : "<th></th>"}</tr></thead>
            <tbody>${lista.map((x) => `<tr>
              <td data-label="Data" class="num c-full"><b>${fmtData(x.data)}</b></td>
              <td data-label="Pressão" class="r num">${textoPA(x) || "—"}</td>
              <td data-label="Glicemia" class="r num">${fmtVital("glicemia", x.glicemia)}</td>
              <td data-label="HbA1c" class="r num">${fmtVital("hba1c", x.hba1c)}</td>
              <td data-label="Colesterol" class="r num">${fmtVital("colesterol", x.colesterol)}</td>
              <td data-label="Triglic." class="r num">${fmtVital("triglicerides", x.triglicerides)}</td>
              ${paraRelatorio ? "" : `<td class="r"><button class="icon-btn" data-action="editar-registro" data-aba="exames" data-id="${esc(x.id)}" aria-label="Editar exames de ${fmtData(x.data)}">${ICON.edit}</button></td>`}
            </tr>`).join("")}</tbody>
          </table></div>`}
        </div>
      </section>`;
  }

  // ---------------------------------------------------------
  // Tela: Resultados da clínica (curva média de perda por semana)
  // ---------------------------------------------------------
  const filtroResultados = { publico: "" };

  function telaResultados() {
    cabecalho("Resultados", "Perda média por semana de tratamento, com todos os pacientes alinhados pelo início", "");
    const view = $("#view");
    if (!Store.pacientes.length) { view.innerHTML = vazioInicial(); return; }
    const publicos = atualizarListaPublicos();
    const pacs = Store.pacientes.filter((p) => !filtroResultados.publico || p.publico === filtroResultados.publico);

    // % perdido por paciente em cada semana (última pesagem da semana)
    const porSemana = {};
    const finais = [];
    pacs.forEach((p) => {
      if (!p.pesoInicial || !p.dataInicio) return;
      const visto = {};
      Store.registrosDe(p.id).filter((x) => x.peso != null).forEach((x) => {
        const sem = Math.round(diasEntre(p.dataInicio, x.data) / 7);
        if (sem < 0) return;
        visto[sem] = ((p.pesoInicial - x.peso) / p.pesoInicial) * 100;
      });
      Object.entries(visto).forEach(([s, v]) => { (porSemana[s] ||= []).push(v); });
      const sems = Object.keys(visto).map(Number);
      if (sems.length) finais.push({ p, pct: visto[Math.max(...sems)], semanas: Math.max(...sems) });
    });
    const pontos = Object.entries(porSemana)
      .map(([s, vals]) => ({ x: Number(s), y: vals.reduce((a, b) => a + b, 0) / vals.length, n: vals.length }))
      .filter((pt) => pt.x > 0)
      .sort((a, b) => a.x - b.x);
    const pontosValidos = pontos.filter((pt) => pt.n >= 2 || pacs.length < 3);
    const marcosSem = [4, 8, 12, 16, 24, 36, 52].map((s) => ({ s, pt: pontos.find((pt) => pt.x === s) })).filter((m) => m.pt);
    const faixas = [5, 10, 15].map((m) => ({ m, n: finais.filter((f) => f.pct >= m).length }));

    view.innerHTML = `
      <div class="filters">
        <select id="resPublico" aria-label="Filtrar por público">
          <option value="">Todos os públicos</option>
          ${publicos.map((p) => `<option ${p === filtroResultados.publico ? "selected" : ""}>${esc(p)}</option>`).join("")}
        </select>
        <span class="hint">${finais.length} paciente(s) com pesagens${Store.modo === "sheets" && !ehAdminNuvem() ? " · somente os seus" : ""}</span>
      </div>

      <section class="kpis">
        ${faixas.map(({ m, n }) => `<div class="card kpi"><span>Perderam ${m}% ou mais</span><b>${n}</b><small>${finais.length ? Math.round((n / finais.length) * 100) + "% dos pacientes" : "—"}</small></div>`).join("")}
        <div class="card kpi"><span>Perda média atual</span><b>${finais.length ? pct(finais.reduce((a, f) => a + f.pct, 0) / finais.length) : "—"}</b><small>na última pesagem de cada um</small></div>
      </section>

      <section class="card">
        <div class="card__head"><div><h2>Curva média de perda de peso</h2><p>% do peso inicial perdido × semana de tratamento${pacs.length >= 3 ? " · semanas com 2 ou mais pacientes" : ""}</p></div></div>
        <div class="card__body"><div class="chart" id="curva"></div></div>
      </section>

      <section class="grid-2">
        <div class="card">
          <div class="card__head"><div><h2>Marcos do tratamento</h2><p>Perda média em semanas de referência</p></div></div>
          <div class="table-wrap"><table>
            <thead><tr><th>Semana</th><th class="r">Perda média</th><th class="r">Pacientes</th></tr></thead>
            <tbody>${marcosSem.length ? marcosSem.map(({ s, pt }) => `<tr><td>Semana ${s}</td><td class="r num"><b>${pct(pt.y)}</b></td><td class="r num">${pt.n}</td></tr>`).join("")
              : `<tr><td colspan="3" class="muted">Ainda não há pesagens nas semanas 4, 8, 12…</td></tr>`}</tbody>
          </table></div>
        </div>
        <div class="card">
          <div class="card__head"><div><h2>Ranking atual</h2><p>% perdido na última pesagem</p></div></div>
          <div class="card__body"><div class="barras">${[...finais].sort((a, b) => b.pct - a.pct).slice(0, 10).map((f) => `
            <a class="barra" href="#/paciente/${esc(f.p.id)}"><span>${esc(f.p.nome)}</span><div class="barra__trilho barra__trilho--bom"><i style="width:${Math.max(0, Math.min(100, (f.pct / 20) * 100))}%"></i></div><b class="num">${pct(f.pct)}</b></a>`).join("") || '<p class="muted">Sem pesagens.</p>'}
          </div></div>
        </div>
      </section>`;

    $("#resPublico").addEventListener("change", (e) => { filtroResultados.publico = e.target.value; telaResultados(); });
    graficoAtual = () => desenharCurva($("#curva"), pontosValidos);
    graficoAtual();
  }

  // Curva: x = semana, y = % perdido (uma série, com crosshair e tooltip)
  function desenharCurva(el, pontos) {
    if (!el) return;
    if (pontos.length < 2) { el.innerHTML = `<div class="chart-empty">São necessárias pesagens em pelo menos duas semanas diferentes.</div>`; return; }
    const W = Math.max(280, el.clientWidth), H = W < 520 ? 220 : 280;
    const m = { l: 44, r: 20, t: 18, b: 30 };
    const x0 = 0, x1 = Math.max(...pontos.map((p) => p.x));
    let y1 = Math.max(5, Math.ceil(Math.max(...pontos.map((p) => p.y)) / 5) * 5);
    const y0 = Math.min(0, Math.floor(Math.min(...pontos.map((p) => p.y))));
    const x = (v) => m.l + ((v - x0) / (x1 - x0 || 1)) * (W - m.l - m.r);
    const y = (v) => m.t + ((y1 - v) / (y1 - y0)) * (H - m.t - m.b);
    const passo = y1 - y0 > 20 ? 10 : 5;
    const ticksY = []; for (let v = Math.ceil(y0 / passo) * passo; v <= y1; v += passo) ticksY.push(v);
    const passoX = x1 > 30 ? 8 : x1 > 12 ? 4 : 2;
    const ticksX = []; for (let v = 0; v <= x1; v += passoX) ticksX.push(v);
    const pts = [{ x: 0, y: 0 }, ...pontos].map((p) => [x(p.x), y(p.y)]);
    const linha = pts.map((c, i) => (i ? "L" : "M") + c[0].toFixed(1) + " " + c[1].toFixed(1)).join("");
    const ult = pontos[pontos.length - 1];
    el.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Curva média de perda de peso: ${pct(ult.y)} na semana ${ult.x}">
        <g class="grid">${ticksY.map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`).join("")}</g>
        <g class="axis">
          ${ticksY.map((v) => `<text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`).join("")}
          ${ticksX.map((v) => `<text x="${x(v)}" y="${H - 8}" text-anchor="middle">${v === 0 ? "início" : "sem " + v}</text>`).join("")}
        </g>
        <path class="area" d="${linha}L${x(ult.x).toFixed(1)} ${y(0)}L${x(0)} ${y(0)}Z"/>
        <path class="line" d="${linha}"/>
        ${pontos.length <= 60 ? pontos.map((p) => `<circle class="dot" cx="${x(p.x)}" cy="${y(p.y)}" r="4"/>`).join("") : ""}
        <text x="${Math.min(x(ult.x), W - m.r)}" y="${y(ult.y) - 12}" text-anchor="end" style="fill:var(--text);font-size:12px;font-weight:600">${pct(ult.y)}</text>
        <line class="cross" y1="${m.t}" y2="${H - m.b}"/><circle class="hot" r="6"/>
        <rect class="hit" x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>
      </svg><div class="tooltip" role="status"></div>`;
    const svg = $("svg", el), cross = $(".cross", el), hot = $(".hot", el), tip = $(".tooltip", el);
    const mover = (ev) => {
      const box = svg.getBoundingClientRect();
      const px = ((ev.clientX - box.left) / box.width) * W;
      let i = 0;
      pontos.forEach((p, j) => { if (Math.abs(x(p.x) - px) < Math.abs(x(pontos[i].x) - px)) i = j; });
      const p = pontos[i], cx = x(p.x), cy = y(p.y);
      cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); hot.setAttribute("cx", cx); hot.setAttribute("cy", cy);
      tip.innerHTML = `Semana ${p.x}<br><b>${pct(p.y)}</b> de perda média<br>${p.n} paciente(s)`;
      tip.style.left = Math.max(70, Math.min(box.width - 70, (cx / W) * box.width)) + "px";
      tip.style.top = (cy / H) * box.height + "px";
      el.classList.add("is-hover");
    };
    const hit = $(".hit", el);
    hit.addEventListener("pointermove", mover);
    hit.addEventListener("pointerdown", mover);
    hit.addEventListener("pointerleave", () => el.classList.remove("is-hover"));
  }

  // ---------------------------------------------------------
  // Link pessoal do paciente (janela)
  // ---------------------------------------------------------
  let linkPacienteId = null;
  function abrirLink(id) {
    linkPacienteId = id;
    const p = Store.paciente(id);
    if (!p) return;
    const ativo = linkAtivo(p);
    $("#linkConteudo").innerHTML = ativo ? `
      <p>Envie este link para <b>${esc(p.nome)}</b>. Por ele, o paciente informa peso, dose, cintura e como está se sentindo, <b>sem senha</b>. O link não mostra nenhum dado, só permite enviar.</p>
      <label class="f"><span>Link pessoal (válido até ${fmtData(p.linkExpira)})</span><input id="linkUrl" readonly value="${esc(urlLinkPaciente(p))}" /></label>
      <div class="row-btns">
        <button class="btn btn--primary" data-action="copiar-link">Copiar link</button>
        ${botaoWhats(p, "link", false, urlLinkPaciente(p), "Enviar pelo WhatsApp")}
      </div>
      <p class="hint">Os envios aparecem na ficha como <i>"enviado pelo paciente"</i> e no Painel, em <b>Enviados pelos pacientes</b>.</p>
      <div class="row-btns" style="border-top:1px solid var(--line);padding-top:14px">
        <button class="btn btn--ghost btn--sm" data-action="novo-link">Gerar novo link (o atual para de funcionar)</button>
        <button class="btn btn--ghost btn--sm" data-action="desativar-link">Desativar link</button>
      </div>` : `
      <p>Gere um link pessoal para <b>${esc(p.nome)}</b> enviar o peso semanal, a dose aplicada, a cintura e os efeitos sentidos, sem precisar de senha.</p>
      <ul class="steps-list">
        <li>O link <b>só permite enviar</b>: não mostra peso, histórico nem dados de ninguém.</li>
        <li>Vale por <b>120 dias</b>. Você pode desativar ou trocar a qualquer momento.</li>
        <li>Limite de 6 envios por dia, e cada envio fica marcado como <i>"enviado pelo paciente"</i>.</li>
      </ul>
      <div class="row-btns"><button class="btn btn--primary" data-action="novo-link">Gerar link</button></div>`;
    $("#dlgLink").showModal();
  }
  function telaRelatorio(id) {
    const p = Store.paciente(id);
    if (!p) { telaPaciente(id); return; }
    const r = resumo(p);
    const u = Store.usuario;
    cabecalho(
      "Relatório — " + p.nome,
      `<a href="#/paciente/${esc(p.id)}">← Voltar para a ficha</a>`,
      `<button class="btn btn--primary" data-action="imprimir">${ICON.doc}Imprimir / salvar PDF</button>`
    );

    const pontos = [{ data: p.dataInicio, peso: p.pesoInicial, dose: p.doseInicial, inicio: true }]
      .concat(r.regsPeso.map((x) => ({ data: x.data, peso: x.peso, dose: x.doseMg })))
      .filter((x) => x.data && x.peso != null);
    const pontosCintura = (p.cinturaInicial != null ? [{ data: p.dataInicio, peso: p.cinturaInicial, inicio: true }] : [])
      .concat(r.regs.filter((x) => x.cintura != null).map((x) => ({ data: x.data, peso: x.cintura })));
    let anterior = p.pesoInicial;
    const linhas = r.regs.map((x) => {
      const v = x.peso != null && anterior != null ? anterior - x.peso : null;
      if (x.peso != null) anterior = x.peso;
      return { x, v };
    });

    $("#view").innerHTML = `
      <article class="relatorio">
        <header class="relatorio__topo card">
          <div>
            <p class="muted">Relatório de acompanhamento · Tirzepatida</p>
            <h2>${esc(p.nome)}</h2>
            <p class="muted">${p.publico ? esc(p.publico) + " · " : ""}Início em ${fmtData(p.dataInicio)} · ${r.semanas} semanas de acompanhamento${ehAdminNuvem() ? " · Responsável: " + esc(nomeResponsavel(p.responsavelId)) : ""}</p>
          </div>
          <div class="relatorio__data"><small>Emitido em</small><b>${fmtData(hoje())}</b></div>
        </header>

        <section class="profile">
          <div><span>Peso inicial</span><b>${kg(p.pesoInicial)}</b><small>${fmtData(p.dataInicio)}</small></div>
          <div><span>Peso atual</span><b>${kg(r.pesoAtual)}</b><small>${r.ultimaData ? fmtData(r.ultimaData) : "—"}</small></div>
          <div><span>Peso perdido</span><b>${perdaHtml(r.perdido)}</b><small>${pct(r.perdidoPct)} do peso inicial</small></div>
          <div><span>Cintura</span><b>${r.medidas.cintura.perdido != null ? perdaHtml(r.medidas.cintura.perdido, " cm") : cm(r.medidas.cintura.atual)}</b><small>${r.medidas.cintura.atual != null ? "atual " + cm(r.medidas.cintura.atual) : "sem medidas"}</small></div>
          <div><span>Dose atual</span><b>${mg(r.doseAtual)}</b><small>dose inicial ${mg(p.doseInicial)}</small></div>
          <div><span>${p.pesoMeta ? "Meta" : "IMC atual"}</span><b>${p.pesoMeta ? kg(p.pesoMeta) : r.imc ? nf1.format(r.imc) : "—"}</b><small>${p.pesoMeta ? (r.metaProg != null ? Math.round(r.metaProg * 100) + "% do caminho" : "—") : r.imc ? "kg/m²" : ""}</small></div>
        </section>

        <section class="card"><div class="card__head"><h2>Evolução do peso</h2></div><div class="card__body"><div class="chart" id="relPeso"></div></div></section>
        ${pontosCintura.length >= 2 ? `<section class="card"><div class="card__head"><h2>Evolução da cintura</h2></div><div class="card__body"><div class="chart" id="relCintura"></div></div></section>` : ""}

        ${r.temMedidas ? `
        <section class="card"><div class="card__head"><h2>Medidas corporais (cm)</h2></div>
          <div class="table-wrap"><table>
            <thead><tr><th>Medida</th><th class="r">Inicial</th><th class="r">Atual</th><th class="r">Diferença</th></tr></thead>
            <tbody>${MEDIDAS.filter(({ k }) => r.medidas[k].inicial != null).map(({ k, nome }) => {
              const md = r.medidas[k];
              return `<tr><td>${nome}</td><td class="r num">${cm(md.inicial)}</td><td class="r num">${cm(md.atual)}</td><td class="r num">${md.perdido != null ? perdaHtml(md.perdido, " cm") : "—"}</td></tr>`;
            }).join("")}</tbody>
          </table></div></section>` : ""}

        <section class="card"><div class="card__head"><h2>Registros semanais</h2></div>
          <div class="table-wrap"><table class="tabela-relatorio">
            <thead><tr><th>Data</th><th class="r">Peso</th><th class="r">Variação</th><th class="r">Dose</th><th class="r">Cintura</th><th>Efeitos / observação</th></tr></thead>
            <tbody>
              <tr><td>${fmtData(p.dataInicio)} <span class="tag">Início</span></td><td class="r num">${kg(p.pesoInicial)}</td><td class="r">—</td><td class="r num">${mg(p.doseInicial)}</td><td class="r num">${cm(p.cinturaInicial)}</td><td></td></tr>
              ${linhas.map(({ x, v }) => `<tr>
                <td class="num">${fmtData(x.data)}</td><td class="r num">${kg(x.peso)}</td><td class="r num">${v != null ? perdaHtml(v) : "—"}</td>
                <td class="r num">${mg(x.doseMg)}</td><td class="r num">${cm(x.cintura)}</td>
                <td>${efeitosHtml(x)}${x.observacao ? esc(x.observacao) : ""}</td></tr>`).join("")}
            </tbody>
          </table></div></section>

        ${cardEfeitos(p, r, true)}

        ${cardVitais(p, r, true)}

        ${cardEstoque(p, r, true)}

        ${r.marcos.length ? `<section class="card"><div class="card__head"><h2>Conquistas</h2></div><div class="card__body"><div class="faixa faixa--simples">
          ${r.marcos.map((m) => `<span class="medalha medalha--sm">${esc(m.curto)} <small>${fmtData(m.data)}</small></span>`).join("")}</div></div></section>` : ""}

        ${p.observacoes ? `<section class="card"><div class="card__head"><h2>Observações</h2></div><div class="card__body"><p style="white-space:pre-wrap">${esc(p.observacoes)}</p></div></section>` : ""}

        <footer class="relatorio__rodape muted">Emitido em ${fmtData(hoje())}${u && Store.modo === "sheets" ? " por " + esc(u.nome) : ""} · Controle Semanal de Peso. Documento de acompanhamento; não substitui avaliação médica.</footer>
      </article>`;

    graficoAtual = () => {
      desenharGrafico($("#relPeso"), pontos, p.pesoMeta, "kg");
      desenharGrafico($("#relCintura"), pontosCintura, null, "cm");
    };
    graficoAtual();
  }

  // ---------------------------------------------------------
  // Gráfico de linha (SVG) com crosshair + tooltip
  // ---------------------------------------------------------
  function desenharGrafico(el, pontos, meta, unidade = "kg") {
    if (!el) return;
    const fv = unidade === "cm" ? cm : kg;
    if (pontos.length < 2) {
      el.innerHTML = `<div class="chart-empty">${unidade === "cm"
        ? "Registre ao menos duas medidas de cintura (ou a inicial + uma nova) para ver a evolução."
        : "Registre a primeira pesagem para ver a evolução."}</div>`;
      return;
    }
    const W = Math.max(280, el.clientWidth);
    const H = W < 520 ? 220 : 280;
    const m = { l: 44, r: 20, t: 18, b: 30 };

    const ts = pontos.map((p) => dt(p.data).getTime());
    let t0 = Math.min(...ts), t1 = Math.max(...ts);
    if (t0 === t1) t1 = t0 + 864e5;

    const valores = pontos.map((p) => p.peso).concat(meta ? [meta] : []);
    let y0 = Math.min(...valores) - 1, y1 = Math.max(...valores) + 1;
    const bruto = (y1 - y0) / 4;
    const pot = Math.pow(10, Math.floor(Math.log10(bruto)));
    const n = bruto / pot;
    const passo = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pot;
    y0 = Math.floor(y0 / passo) * passo;
    y1 = Math.ceil(y1 / passo) * passo;

    const x = (t) => m.l + ((t - t0) / (t1 - t0)) * (W - m.l - m.r);
    const y = (v) => m.t + ((y1 - v) / (y1 - y0)) * (H - m.t - m.b);
    const xy = pontos.map((p, i) => [x(ts[i]), y(p.peso)]);

    const ticksY = [];
    for (let v = y0; v <= y1 + 1e-9; v += passo) ticksY.push(v);

    const k = Math.min(pontos.length, W < 520 ? 4 : 6);
    const idxX = [...new Set(Array.from({ length: k }, (_, i) => Math.round((i * (pontos.length - 1)) / (k - 1))))];

    const linha = xy.map((c, i) => (i ? "L" : "M") + c[0].toFixed(1) + " " + c[1].toFixed(1)).join("");
    const area = linha + `L${xy[xy.length - 1][0].toFixed(1)} ${H - m.b}L${xy[0][0].toFixed(1)} ${H - m.b}Z`;
    const ult = xy[xy.length - 1];

    el.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Gráfico da evolução ${unidade === "cm" ? "da cintura" : "do peso"}, de ${fv(pontos[0].peso)} a ${fv(pontos[pontos.length - 1].peso)}">
        <g class="grid">${ticksY.map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`).join("")}</g>
        <g class="axis">
          ${ticksY.map((v) => `<text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${nfDose.format(v)}</text>`).join("")}
          ${idxX.map((i, j) => `<text x="${xy[i][0]}" y="${H - 8}" text-anchor="${j === 0 ? "start" : j === idxX.length - 1 ? "end" : "middle"}">${fmtCurta(pontos[i].data)}</text>`).join("")}
        </g>
        ${meta ? `<line class="ref" x1="${m.l}" x2="${W - m.r}" y1="${y(meta)}" y2="${y(meta)}"/><text class="ref-label" x="${m.l + 6}" y="${y(meta) - 6}">Meta ${kg(meta)}</text>` : ""}
        <path class="area" d="${area}"/>
        <path class="line" d="${linha}"/>
        ${pontos.length <= 40 ? xy.map((c) => `<circle class="dot" cx="${c[0]}" cy="${c[1]}" r="4"/>`).join("") : ""}
        <text class="axis" x="${Math.min(ult[0], W - m.r)}" y="${ult[1] - 12}" text-anchor="end" style="fill:var(--text);font-size:12px;font-weight:600">${fv(pontos[pontos.length - 1].peso)}</text>
        <line class="cross" y1="${m.t}" y2="${H - m.b}"/>
        <circle class="hot" r="6"/>
        <rect class="hit" x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>
      </svg>
      <div class="tooltip" role="status"></div>`;

    const svg = $("svg", el), cross = $(".cross", el), hot = $(".hot", el), tip = $(".tooltip", el);
    const mover = (ev) => {
      const box = svg.getBoundingClientRect();
      const px = ((ev.clientX - box.left) / box.width) * W;
      let i = 0;
      xy.forEach((c, j) => { if (Math.abs(c[0] - px) < Math.abs(xy[i][0] - px)) i = j; });
      const [cx, cy] = xy[i];
      const p = pontos[i];
      cross.setAttribute("x1", cx); cross.setAttribute("x2", cx);
      hot.setAttribute("cx", cx); hot.setAttribute("cy", cy);
      const total = pontos[0].peso - p.peso;
      tip.innerHTML = `${fmtData(p.data)}${p.inicio ? " · início" : ""}<br><b>${fv(p.peso)}</b>${unidade === "kg" ? " · " + mg(p.dose) : ""}` +
        `${i > 0 ? `<br>Desde ${pontos[0].inicio ? "o início" : fmtData(pontos[0].data)}: ${total >= 0 ? "−" : "+"}${nf1.format(Math.abs(total))} ${unidade}` : ""}`;
      const sx = (cx / W) * box.width, sy = (cy / H) * box.height;
      tip.style.left = Math.max(70, Math.min(box.width - 70, sx)) + "px";
      tip.style.top = sy + "px";
      el.classList.add("is-hover");
    };
    const hit = $(".hit", el);
    hit.addEventListener("pointermove", mover);
    hit.addEventListener("pointerdown", mover);
    hit.addEventListener("pointerleave", () => el.classList.remove("is-hover"));
  }

  // ---------------------------------------------------------
  // Tela: Pesagem da semana (registro rápido em lote)
  // ---------------------------------------------------------
  const lote = { data: null, publico: "", busca: "" };

  function telaRegistrar() {
    lote.data ||= hoje();
    cabecalho("Pesagem da semana", "Registre o peso e a dose de vários pacientes de uma vez");
    const view = $("#view");
    const ativos = Store.pacientes.filter((p) => p.ativo);
    if (!ativos.length) { view.innerHTML = vazioInicial(); return; }

    const publicos = atualizarListaPublicos();
    view.innerHTML = `
      <div class="filters">
        <label class="f" style="min-width:170px"><span>Data da pesagem</span>${campoData("loteData", lote.data, 'id="loteData"')}</label>
        <label class="f" style="min-width:170px"><span>Público</span>
          <select id="lotePublico"><option value="">Todos</option>${publicos.map((p) => `<option ${p === lote.publico ? "selected" : ""}>${esc(p)}</option>`).join("")}</select></label>
        <label class="f search" style="align-self:flex-end">${ICON.search}<input class="input" type="search" id="loteBusca" placeholder="Buscar paciente" value="${esc(lote.busca)}" aria-label="Buscar paciente" /></label>
      </div>
      <div class="card" id="loteLista"></div>`;

    $("#loteData").addEventListener("change", (e) => {
      const iso = brParaIso(e.target.value);
      if (!iso) { toast("Data inválida. Use o formato dd/mm/aaaa.", "error"); e.target.value = isoParaBr(lote.data); return; }
      lote.data = iso;
      listaLote();
    });
    $("#lotePublico").addEventListener("change", (e) => { lote.publico = e.target.value; listaLote(); });
    $("#loteBusca").addEventListener("input", debounce((e) => { lote.busca = e.target.value; listaLote(); }));
    listaLote();
  }

  function listaLote() {
    const termo = lote.busca.trim().toLowerCase();
    const linhas = Store.pacientes
      .filter((p) => p.ativo && (!lote.publico || p.publico === lote.publico) && (!termo || p.nome.toLowerCase().includes(termo)))
      .map((p) => ({ p, r: resumo(p) }))
      .map((l) => ({ ...l, feito: l.r.regs.some((x) => x.data === lote.data) }))
      .sort((a, b) => a.feito - b.feito || a.p.nome.localeCompare(b.p.nome, "pt-BR"));

    const feitos = linhas.filter((l) => l.feito).length;
    $("#loteLista").innerHTML = `
      <div class="card__head"><div><h2>${fmtData(lote.data)}</h2><p>${feitos} de ${linhas.length} pesados nesta data</p></div></div>
      <div class="card__body" style="padding-top:8px">
        ${linhas.length ? `<div class="list">${linhas.map(({ p, r, feito }) => `
          <form class="list__item lote-item" data-id="${esc(p.id)}" style="flex-wrap:wrap">
            <span class="avatar">${feito ? "✓" : esc(iniciais(p.nome))}</span>
            <a class="grow" href="#/paciente/${esc(p.id)}" style="min-width:160px"><b>${esc(p.nome)}</b>
              <small>Atual ${kg(r.pesoAtual)} · ${mg(r.doseAtual)}${r.ultimaData ? " · " + fmtData(r.ultimaData) : ""}</small></a>
            ${feito ? `<span class="badge badge--ok">Registrado</span>` : `
              <input class="input num" style="width:110px" name="peso" type="number" step="0.1" min="20" max="400" inputmode="decimal" placeholder="Peso kg" aria-label="Peso de ${esc(p.nome)}" required />
              <input class="input num" style="width:100px" name="dose" type="number" step="0.5" min="0" max="30" list="listaDoses" inputmode="decimal" value="${r.doseAtual ?? ""}" aria-label="Dose em mg de ${esc(p.nome)}" />
              <input class="input num" style="width:110px" name="cintura" type="number" step="0.1" min="30" max="250" inputmode="decimal" placeholder="Cintura cm" aria-label="Cintura em cm de ${esc(p.nome)} (opcional)" />
              <button class="btn btn--primary btn--sm" type="submit">Salvar</button>`}
          </form>`).join("")}</div>` : `<p class="muted">Nenhum paciente ativo com esse filtro.</p>`}
      </div>`;

    $$(".lote-item").forEach((f) =>
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const peso = Number(f.elements.peso.value);
        if (!f.elements.peso.value || !(peso >= 20 && peso <= 400)) { f.elements.peso.focus(); toast("Informe um peso válido.", "error"); return; }
        const dose = f.elements.dose.value === "" ? null : Number(f.elements.dose.value);
        const cintura = numOuNull(f.elements.cintura.value);
        await executar(() => Store.salvarRegistro({ pacienteId: f.dataset.id, data: lote.data, peso, doseMg: dose, cintura, observacao: "" }), "Pesagem salva");
        listaLote();
        const prox = $(".lote-item input[name=peso]");
        if (prox) prox.focus();
      })
    );
  }

  // ---------------------------------------------------------
  // Tela: Ajustes (armazenamento, backup, exportação)
  // ---------------------------------------------------------
  function telaConfig() {
    cabecalho("Ajustes", "Conta, usuários, conexão e backup");
    const c = Store.config;
    const u = Store.usuario;
    const nuvem = c.modo === "sheets";
    const admin = u.perfil === "admin";
    const podeRestaurar = !nuvem || admin;

    $("#view").innerHTML = `
      <section class="settings">
        <div class="card">
          <div class="card__head"><div><h2>Minha conta</h2><p>${nuvem ? "Login na Planilha Google" : "Senha deste navegador"}</p></div></div>
          <div class="card__body stack">
            <div class="person"><span class="avatar">${esc(iniciais(u.nome))}</span>
              <div><b>${esc(u.nome)}</b><small>${nuvem ? esc(u.usuario) + " · " : ""}${admin ? "Administrador" : "Equipe"}</small></div></div>
            <div class="row-btns">
              <button class="btn btn--ghost" data-action="trocar-senha">Trocar senha</button>
              <button class="btn btn--ghost" data-action="sair">Sair</button>
            </div>
            <p class="hint">Por segurança, o sistema sai sozinho após 30 minutos sem uso${nuvem ? " e a sessão expira em 6 horas" : ""}.</p>
          </div>
        </div>

        ${nuvem && admin ? `
        <div class="card">
          <div class="card__head"><div><h2>Usuários</h2><p>Quem pode acessar o sistema</p></div>
            <button class="btn btn--primary btn--sm" data-action="novo-usuario">${ICON.plus}Novo usuário</button></div>
          <div class="card__body" id="listaUsuarios" style="padding-top:8px"></div>
        </div>

        <div class="card">
          <div class="card__head"><div><h2>Backup automático</h2><p>Cópia semanal da planilha no seu Google Drive</p></div></div>
          <div class="card__body stack" id="backupInfo"><p class="muted">Carregando…</p></div>
        </div>

        <div class="card card--largo">
          <div class="card__head"><div><h2>Histórico de alterações</h2><p>Quem fez o quê: últimas 150 ações</p></div>
            <button class="btn btn--ghost btn--sm" data-action="recarregar-historico">Atualizar</button></div>
          <div class="card__body" id="historicoLista" style="padding-top:8px"><p class="muted">Carregando…</p></div>
        </div>` : ""}

        <div class="card">
          <div class="card__head"><div><h2>Conexão</h2><p>Onde os dados ficam salvos</p></div></div>
          <div class="card__body stack">
            ${nuvem
              ? `<p class="note"><strong>Planilha Google conectada.</strong> Todos os aparelhos que entram com usuário e senha veem os mesmos dados. Nada de saúde fica salvo no aparelho.</p>
                 <p class="hint" style="word-break:break-all">${esc(c.url)}</p>`
              : `<p class="note">Os dados ficam <strong>somente neste navegador</strong>. Se limpar os dados do navegador ou trocar de aparelho, eles não aparecem. Faça backups ou conecte a Planilha Google.</p>`}
            <div class="row-btns"><button class="btn btn--ghost" data-action="alterar-conexao">Alterar conexão…</button></div>
            ${nuvem ? "" : `
            <details class="note">
              <summary style="cursor:pointer"><strong>Como conectar a Planilha Google (5 minutos)</strong></summary>
              <ol class="steps-list" style="margin-top:10px">
                <li>Crie uma planilha em <b>sheets.google.com</b> com sua conta Gmail.</li>
                <li>Menu <b>Extensões → Apps Script</b>. Apague o conteúdo e cole o arquivo <b>apps-script/Codigo.gs</b>.</li>
                <li>Salve, escolha a função <b>configurar</b> e clique em <b>Executar</b>. Autorize e anote o <b>usuário admin e a senha provisória</b> exibidos no registro.</li>
                <li><b>Implantar → Nova implantação → App da Web</b>. Executar como: <b>Eu</b>. Quem pode acessar: <b>Qualquer pessoa</b>.</li>
                <li>Aqui, clique em <b>Alterar conexão</b>, cole a URL e entre com o usuário admin.</li>
              </ol>
              <p style="margin-top:8px">O passo a passo completo está em <b>LEIA-ME.md</b>.</p>
            </details>`}
          </div>
        </div>

        <div class="card">
          <div class="card__head"><div><h2>Backup e exportação</h2><p>${Store.pacientes.length} pacientes · ${Store.registros.length} pesagens</p></div></div>
          <div class="card__body stack">
            <div class="row-btns">
              <button class="btn btn--ghost" data-action="csv-resumo">Resumo por paciente (CSV)</button>
              <button class="btn btn--ghost" data-action="csv-pesagens">Todas as pesagens (CSV)</button>
            </div>
            <p class="hint">Os arquivos CSV abrem no Excel e no Google Planilhas.</p>
            <div class="row-btns">
              <button class="btn btn--ghost" data-action="backup">Baixar backup (.json)</button>
              ${podeRestaurar ? `<label class="btn btn--ghost" style="cursor:pointer">Restaurar backup<input type="file" accept="application/json,.json" id="inpBackup" hidden /></label>` : ""}
            </div>
            ${nuvem && Store.dadosLocaisSalvos().pacientes.length ? `
              <p class="note"><strong>Dados antigos neste aparelho:</strong> ${Store.dadosLocaisSalvos().pacientes.length} paciente(s) cadastrados antes da conexão com a planilha.</p>
              <button class="btn btn--primary" data-action="importar-locais">Importar para a planilha</button>` : ""}
            ${!Store.pacientes.length && podeRestaurar && !nuvem ? `<button class="btn btn--ghost" data-action="exemplo">Carregar dados de exemplo</button>` : ""}
            <p class="note note--warn"><strong>Privacidade:</strong> peso e medicação são dados de saúde (LGPD). Cada pessoa deve ter o próprio usuário, não compartilhe senhas e saia do sistema em computadores compartilhados. Arquivos exportados contêm dados sensíveis: guarde-os com cuidado.</p>
          </div>
        </div>
      </section>`;

    if (nuvem && admin) { carregarUsuarios(); carregarBackup(); carregarHistorico(); }
    if (!podeRestaurar) return;

    $("#inpBackup").addEventListener("change", async (e) => {
      const arq = e.target.files[0];
      e.target.value = "";
      if (!arq) return;
      let json;
      try {
        json = JSON.parse(await arq.text());
        if (!Array.isArray(json.pacientes) || !Array.isArray(json.registros)) throw new Error();
      } catch {
        toast("Arquivo de backup inválido.", "error");
        return;
      }
      const ok = await confirmar(
        "Restaurar backup?",
        `Isso substitui TODOS os dados atuais${Store.modo === "sheets" ? " (inclusive na planilha)" : ""} por ${json.pacientes.length} pacientes e ${json.registros.length} pesagens do arquivo.`,
        "Restaurar"
      );
      if (!ok) return;
      await executar(() => Store.substituirTudo(json), "Backup restaurado");
      telaConfig();
    });
  }

  // Backup automático (admin)
  function mostrarBackup(s) {
    const el = $("#backupInfo");
    if (!el) return;
    const quando = s.ultimo ? new Date(s.ultimo).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : null;
    el.innerHTML = `
      <p>${s.ativo ? '<span class="badge badge--ok">Ativo</span> Toda segunda-feira, por volta das 3h.' : '<span class="badge badge--warn">Não ativado</span>'}</p>
      <p class="muted">${quando ? "Último backup: <b>" + quando + "</b>." : "Nenhum backup feito ainda."} São mantidas as ${s.manter || 8} cópias mais recentes.</p>
      ${s.pastaUrl ? `<p><a class="inline-link" href="${esc(s.pastaUrl)}" target="_blank" rel="noopener">Abrir pasta de backups no Google Drive</a></p>` : ""}
      ${s.ativo ? "" : `<p class="note">Para ativar: no editor do Apps Script, escolha a função <b>instalarBackup</b> e clique em <b>Executar</b> (uma vez só).</p>`}
      <div class="row-btns"><button class="btn btn--ghost" data-action="backup-agora">Fazer backup agora</button></div>`;
  }
  async function carregarBackup() {
    try { mostrarBackup(await Store.statusBackup()); }
    catch (err) {
      if (err.code === "AUTH") return mostrarLogin(err.message);
      const el = $("#backupInfo");
      if (el) el.innerHTML = `<p class="hint hint--error">${esc(err.message)}</p>`;
    }
  }

  // Histórico de alterações (admin)
  async function carregarHistorico() {
    const el = $("#historicoLista");
    if (!el) return;
    let itens;
    try { itens = await Store.listarHistorico(); }
    catch (err) {
      if (err.code === "AUTH") return mostrarLogin(err.message);
      el.innerHTML = `<p class="hint hint--error">${esc(err.message)}</p>`;
      return;
    }
    if (!itens.length) { el.innerHTML = `<p class="muted">Nenhuma ação registrada ainda.</p>`; return; }
    el.innerHTML = `<div class="table-wrap"><table class="table-cards">
      <thead><tr><th>Quando</th><th>Usuário</th><th>Ação</th><th>Paciente / alvo</th><th>Detalhe</th></tr></thead>
      <tbody>${itens.map((h) => `<tr>
        <td data-label="Quando" class="num">${esc(new Date(h.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }))}</td>
        <td data-label="Usuário">${esc(h.usuario)}</td>
        <td data-label="Ação"><b>${esc(h.acao)}</b></td>
        <td data-label="Alvo">${esc(h.alvo) || '<span class="muted">—</span>'}</td>
        <td data-label="Detalhe" class="c-full"><small class="muted">${esc(h.detalhe)}</small></td>
      </tr>`).join("")}</tbody></table></div>`;
  }

  // ---------------------------------------------------------
  // Exportações
  // ---------------------------------------------------------
  function baixar(nome, conteudo, tipo) {
    const blob = new Blob([conteudo], { type: tipo });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const csvCel = (v) => {
    if (v === null || v === undefined) return "";
    if (typeof v === "number") return String(Math.round(v * 100) / 100).replace(".", ",");
    const s = String(v);
    return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const csv = (linhas) => "﻿" + linhas.map((l) => l.map(csvCel).join(";")).join("\r\n");

  function exportarResumo() {
    const linhas = [["Paciente", "Telefone", "Público", "Situação", "Data início", "Peso inicial (kg)", "Peso atual (kg)", "Peso perdido (kg)", "Perdido (%)", "Dose inicial (mg)", "Dose atual (mg)", "Última pesagem", "Nº pesagens", "Peso meta (kg)",
      ...MEDIDAS.flatMap(({ nome }) => [`${nome} inicial (cm)`, `${nome} atual (cm)`, `${nome} perdida (cm)`]),
      "Frascos adquiridos", "Medicação adquirida (mg)", "Medicação aplicada (mg)", "Saldo (mg)", "Doses restantes", "Última dose prevista"]];
    Store.pacientes.forEach((p) => {
      const r = resumo(p);
      linhas.push([p.nome, p.telefone, p.publico, r.status.txt, fmtData(p.dataInicio), p.pesoInicial, r.pesoAtual, r.perdido, r.perdidoPct, p.doseInicial, r.doseAtual, fmtData(r.ultimaData), r.regsPeso.length, p.pesoMeta,
        ...MEDIDAS.flatMap(({ k }) => [r.medidas[k].inicial, r.medidas[k].atual, r.medidas[k].perdido]),
        ...(r.estoque ? [r.estoque.frascos, r.estoque.totalMg, r.estoque.usadoMg, r.estoque.saldoMg, r.estoque.dosesRestantes, fmtData(r.estoque.ultimaDosePrevista)] : ["", "", "", "", "", ""])]);
    });
    baixar(`resumo-pacientes-${hoje()}.csv`, csv(linhas), "text/csv;charset=utf-8");
  }

  function exportarPesagens() {
    const linhas = [["Paciente", "Público", "Data início", "Peso inicial (kg)", "Data", "Peso (kg)", "Dose (mg)", "Variação (kg)", "Total perdido (kg)",
      ...MEDIDAS.map(({ nome }) => `${nome} (cm)`), "Efeitos", "Intensidade",
      ...VITAIS.map(({ nome, un }) => `${nome} (${un})`), "Origem", "Observação"]];
    Store.pacientes.forEach((p) => {
      let ant = p.pesoInicial;
      Store.registrosDe(p.id).forEach((reg) => {
        const temPeso = reg.peso != null;
        linhas.push([p.nome, p.publico, fmtData(p.dataInicio), p.pesoInicial, fmtData(reg.data), reg.peso, reg.doseMg,
          temPeso && ant != null ? ant - reg.peso : null, temPeso ? p.pesoInicial - reg.peso : null,
          ...MEDIDAS.map(({ k }) => reg[k]), listaEfeitos(reg).map(nomeEfeito).join(", "), INTENSIDADES[reg.intensidade] || "",
          ...VITAIS.map(({ k }) => reg[k]), reg.origem === "paciente" ? "Paciente (link)" : "Equipe", reg.observacao]);
        if (temPeso) ant = reg.peso;
      });
    });
    baixar(`pesagens-${hoje()}.csv`, csv(linhas), "text/csv;charset=utf-8");
  }

  // ---------------------------------------------------------
  // Dados de exemplo
  // ---------------------------------------------------------
  function gerarExemplo() {
    const base = [
      ["Paciente Exemplo 1", "Particular", 98.4, 12, 80, 165],
      ["Paciente Exemplo 2", "Clínica Centro", 112.0, 20, 90, 178],
      ["Paciente Exemplo 3", "Particular", 86.7, 6, 72, 160],
      ["Paciente Exemplo 4", "Convênio", 104.2, 16, 85, 170],
      ["Paciente Exemplo 5", "Clínica Centro", 92.5, 9, 78, 168],
      ["Paciente Exemplo 6", "Convênio", 120.3, 3, 95, 182],
    ];
    const pacientes = [], registros = [], compras = [];
    base.forEach(([nome, publico, peso, semanas, meta, altura], k) => {
      const id = Store.uid() + k;
      const inicio = addDias(hoje(), -7 * semanas - (k % 3));
      const r1 = (v) => Math.round(v * 10) / 10;
      const ini = { cintura: r1(peso * 1.02), abdomen: r1(peso * 1.1), quadril: r1(peso * 1.15), braco: r1(peso * 0.35), coxa: r1(peso * 0.6) };
      pacientes.push({ id, nome, telefone: "", publico, dataInicio: inicio, pesoInicial: peso, doseInicial: 2.5, pesoMeta: meta, altura, observacoes: "", ativo: true,
        consentimento: k !== 4, consentimentoData: k !== 4 ? inicio : "", consentimentoPor: k !== 4 ? "Exemplo" : "",
        cinturaInicial: ini.cintura, abdomenInicial: ini.abdomen, quadrilInicial: ini.quadril, bracoInicial: ini.braco, coxaInicial: ini.coxa });
      let atual = peso;
      const ultimaSemana = k === 3 ? semanas - 2 : semanas; // um paciente atrasado
      for (let s = 1; s <= ultimaSemana; s++) {
        atual -= 0.4 + Math.random() * 0.9 - (s % 5 === 0 ? 0.8 : 0);
        const dose = Math.min(15, 2.5 * (1 + Math.floor((s - 1) / 4)));
        const perda = peso - atual;
        const med = s % 2 === 0 // medidas a cada 2 semanas
          ? { cintura: r1(ini.cintura - perda * 0.9), abdomen: r1(ini.abdomen - perda * 1.0), quadril: r1(ini.quadril - perda * 0.6), braco: r1(ini.braco - perda * 0.15), coxa: r1(ini.coxa - perda * 0.3) }
          : {};
        const ef = s <= 2 ? { efeitos: "nausea", intensidade: "leve" }
          : s === 5 ? { efeitos: "nausea,constipacao", intensidade: "moderado" }
          : k === 1 && s === semanas ? { efeitos: "vomito,nausea", intensidade: "intenso" }
          : {};
        // exames a cada 8 semanas (melhora gradual), pressão a cada 4
        const ex = s % 8 === 0 ? { glicemia: Math.round(118 - s * 1.2 - k), hba1c: r1(6.6 - s * 0.05), colesterol: Math.round(215 - s * 1.5), triglicerides: Math.round(190 - s * 3) } : {};
        const pa = s % 4 === 0 ? { paSis: Math.round(138 - s * 0.6), paDia: Math.round(88 - s * 0.3) } : {};
        registros.push({ id: Store.uid() + k + "_" + s, pacienteId: id, data: addDias(inicio, 7 * s), peso: r1(atual), doseMg: dose, ...med, ...ef, ...ex, ...pa,
          origem: k === 0 && s === ultimaSemana ? "paciente" : "", observacao: s === 5 ? "Leve náusea nos 2 primeiros dias" : "" });
      }
    });
    // Compras de frascos de 15 mg: uma no início e outra depois, com sobras diferentes por paciente
    pacientes.forEach((p, k) => {
      const usado = (p.doseInicial || 0) + registros.filter((r) => r.pacienteId === p.id).reduce((s, r) => s + (r.doseMg || 0), 0);
      const extra = [2, 15, 30, 0, 20, 10][k % 6];
      const total = Math.ceil((usado + extra) / 15);
      const primeira = Math.max(1, Math.ceil(total / 2));
      compras.push({ id: Store.uid() + "c1" + k, pacienteId: p.id, data: p.dataInicio, frascos: primeira, mgPorFrasco: 15, observacao: "Compra inicial" });
      if (total > primeira) compras.push({ id: Store.uid() + "c2" + k, pacienteId: p.id, data: addDias(p.dataInicio, 35), frascos: total - primeira, mgPorFrasco: 15, observacao: "Reposição" });
    });
    return { pacientes, registros, compras };
  }

  // ---------------------------------------------------------
  // Modal: paciente
  // ---------------------------------------------------------
  function abrirPaciente(id, aba = "dados") {
    const dlg = $("#dlgPaciente");
    const f = $("#formPaciente");
    f.reset();
    $$(".f", f).forEach((x) => x.classList.remove("is-invalid"));
    const p = id ? Store.paciente(id) : null;
    $("#dlgPacienteTitle").textContent = p ? "Editar paciente" : "Novo paciente";
    atualizarListaPublicos();
    const v = p || { dataInicio: hoje(), doseInicial: 2.5, ativo: true };
    ["id", "nome", "telefone", "publico", "pesoInicial", "doseInicial", "pesoMeta", "altura", "observacoes", ...MEDIDAS.map(({ k }) => k + "Inicial")].forEach((k) => {
      f.elements[k].value = v[k] ?? "";
    });
    f.elements.dataInicio.value = isoParaBr(v.dataInicio);
    f.elements.ativo.value = String(v.ativo !== false);
    f.elements.consentimento.checked = !!v.consentimento;

    // Responsável: só o admin escolhe/transfere; a equipe sempre fica com os próprios pacientes
    const admin = ehAdminNuvem();
    const sel = f.elements.responsavelId;
    $("#campoResponsavel").hidden = !admin;
    sel.disabled = !admin;
    if (admin) {
      const atual = p ? p.responsavelId : Store.usuario.id;
      const opcoes = usuariosCache.filter((u) => u.ativo || u.id === atual).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      const conhecido = opcoes.some((u) => u.id === atual);
      sel.innerHTML = (conhecido ? "" : `<option value="">Sem responsável</option>`) +
        opcoes.map((u) => `<option value="${esc(u.id)}">${esc(u.nome)}${u.perfil === "admin" ? " (admin)" : ""}</option>`).join("");
      sel.value = conhecido ? atual : "";
    }
    mostrarAba(f, aba);
    dlg.showModal();
    setTimeout(() => (aba === "medidas" ? f.elements.cinturaInicial : f.elements.nome).focus(), 50);
  }

  $("#formPaciente").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    let valido = true;
    ["nome", "dataInicio", "pesoInicial"].forEach((k) => {
      let ok = f.elements[k].checkValidity() && f.elements[k].value.trim() !== "";
      if (k === "dataInicio" && ok) ok = !!brParaIso(f.elements[k].value);
      f.elements[k].closest(".f").classList.toggle("is-invalid", !ok);
      if (!ok) valido = false;
    });
    if (!valido) {
      mostrarAba(f, "dados");
      toast(f.elements.dataInicio.value && !brParaIso(f.elements.dataInicio.value) ? "Data de início inválida. Use dd/mm/aaaa." : "Preencha os campos obrigatórios.", "error");
      return;
    }
    const medInvalida = MEDIDAS.find(({ k }) => !f.elements[k + "Inicial"].checkValidity());
    if (medInvalida) { mostrarAba(f, "medidas"); toast(`Valor de ${medInvalida.nome.toLowerCase()} fora do intervalo esperado.`, "error"); return; }

    const dados = Object.fromEntries(new FormData(f));
    dados.dataInicio = brParaIso(dados.dataInicio);
    dados.ativo = dados.ativo === "true";
    dados.consentimento = f.elements.consentimento.checked;
    const novo = !dados.id;
    const p = await executar(() => Store.salvarPaciente(dados), novo ? "Paciente cadastrado" : "Paciente atualizado");
    $("#dlgPaciente").close();
    if (novo) location.hash = "#/paciente/" + p.id;
    else render();
  });

  // ---------------------------------------------------------
  // Modal: pesagem
  // ---------------------------------------------------------
  function abrirRegistro({ pacienteId = "", registroId = "", aba = "dados" } = {}) {
    const ativos = Store.pacientes.filter((p) => p.ativo || p.id === pacienteId).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    if (!ativos.length) { toast("Cadastre um paciente primeiro."); abrirPaciente(); return; }

    const f = $("#formRegistro");
    f.reset();
    $$(".f", f).forEach((x) => x.classList.remove("is-invalid"));
    const reg = registroId ? Store.registros.find((r) => r.id === registroId) : null;
    if (reg) pacienteId = reg.pacienteId;

    f.elements.pacienteId.innerHTML = `<option value="">Selecione…</option>` + ativos.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}${p.publico ? " — " + esc(p.publico) : ""}</option>`).join("");
    f.elements.pacienteId.value = pacienteId;
    f.elements.pacienteId.disabled = !!reg;
    f.elements.id.value = reg ? reg.id : "";
    f.elements.data.value = isoParaBr(reg ? reg.data : hoje());
    f.elements.peso.value = reg ? reg.peso ?? "" : "";
    f.elements.observacao.value = reg ? reg.observacao : "";
    MEDIDAS.forEach(({ k }) => { f.elements[k].value = reg ? reg[k] ?? "" : ""; });
    const marcados = listaEfeitos(reg);
    $$("#efeitosChecks input", f).forEach((c) => { c.checked = marcados.includes(c.value); });
    f.elements.intensidade.value = reg ? reg.intensidade || "" : "";
    VITAIS.forEach(({ k }) => { f.elements[k].value = reg ? reg[k] ?? "" : ""; });
    if (reg) f.elements.doseMg.value = reg.doseMg ?? "";
    else if (pacienteId && aba !== "medidas" && aba !== "exames") f.elements.doseMg.value = resumo(Store.paciente(pacienteId)).doseAtual ?? "";
    $("#dlgRegistroTitle").textContent = reg ? "Editar registro"
      : { medidas: "Registrar medidas", efeitos: "Registrar efeitos", exames: "Registrar exames" }[aba] || "Registrar pesagem";

    mostrarAba(f, aba);
    dicaRegistro();
    chipsDose();
    $("#dlgRegistro").showModal();
    setTimeout(() => (!pacienteId ? f.elements.pacienteId
      : aba === "medidas" ? f.elements.cintura
      : aba === "efeitos" ? $("#efeitosChecks input", f)
      : aba === "exames" ? f.elements.paSis : f.elements.peso).focus(), 50);
  }

  // Caixas de seleção dos efeitos e campos de exames (montados uma vez)
  $("#efeitosChecks").innerHTML = EFEITOS.map(({ k, nome }) =>
    `<label class="check${k === "esquecida" ? " check--alerta" : ""}"><input type="checkbox" value="${k}" /><span>${nome}</span></label>`).join("");
  $("#vitaisCampos").innerHTML = VITAIS.map(({ k, nome, un, min, max, step }) =>
    `<label class="f"><span>${nome} (${un})</span><input type="number" name="${k}" min="${min}" max="${max}" step="${step}" inputmode="decimal" /></label>`).join("");

  function chipsDose() {
    const f = $("#formRegistro");
    const atual = Number(f.elements.doseMg.value);
    $("#doseChips").innerHTML = DOSES.map((d) => `<button type="button" data-dose="${d}" class="${atual === d ? "is-active" : ""}">${nfDose.format(d)} mg</button>`).join("");
  }

  function dicaRegistro() {
    const f = $("#formRegistro");
    const p = Store.paciente(f.elements.pacienteId.value);
    const hint = $("#registroHint");
    if (!p) { hint.textContent = ""; return; }
    const r = resumo(p);
    const dataIso = brParaIso(f.elements.data.value);
    const msgs = [`Último peso: ${kg(r.pesoAtual)}${r.ultimaData ? " em " + fmtData(r.ultimaData) : " (inicial)"} · dose ${mg(r.doseAtual)}.`];
    const peso = Number(f.elements.peso.value);
    if (peso && r.pesoAtual && Math.abs(peso - r.pesoAtual) >= 5) msgs.push("⚠️ Diferença de " + nf1.format(Math.abs(peso - r.pesoAtual)) + " kg em relação à última pesagem — confira o valor.");
    if (f.elements.data.value.length === 10 && !dataIso) msgs.push("⚠️ Data inválida — use dd/mm/aaaa.");
    if (dataIso && !f.elements.id.value && r.regs.some((x) => x.data === dataIso)) msgs.push("⚠️ Já existe um registro nesta data.");
    if (dataIso && p.dataInicio && dataIso < p.dataInicio) msgs.push("⚠️ Data anterior ao início do acompanhamento.");
    hint.textContent = msgs.join(" ");

    // Medidas anteriores como referência
    const ref = MEDIDAS.filter(({ k }) => r.medidas[k].atual != null).map(({ k, nome }) => `${nome} ${cm(r.medidas[k].atual)}`);
    $("#medidasHint").textContent = ref.length
      ? `Últimas medidas: ${ref.join(" · ")}. Preencha as que foram tiradas nesta data.`
      : "Medidas em centímetros. Preencha as que foram tiradas nesta data.";
  }

  $("#formRegistro").addEventListener("input", (e) => {
    if (e.target.name === "doseMg") chipsDose();
    dicaRegistro();
  });
  $("#formRegistro").addEventListener("change", (e) => {
    if (e.target.name === "pacienteId") {
      const p = Store.paciente(e.target.value);
      if (p && !e.currentTarget.elements.id.value) e.currentTarget.elements.doseMg.value = resumo(p).doseAtual ?? "";
      chipsDose();
      dicaRegistro();
    }
  });
  $("#doseChips").addEventListener("click", (e) => {
    const b = e.target.closest("[data-dose]");
    if (!b) return;
    $("#formRegistro").elements.doseMg.value = b.dataset.dose;
    chipsDose();
  });

  $("#formRegistro").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const marcar = (nome, ok) => f.elements[nome].closest(".f").classList.toggle("is-invalid", !ok);
    $$(".f", f).forEach((x) => x.classList.remove("is-invalid"));

    if (!f.elements.pacienteId.value) { marcar("pacienteId", false); toast("Selecione o paciente.", "error"); return; }
    const dataIso = brParaIso(f.elements.data.value);
    if (!dataIso) { marcar("data", false); toast("Data inválida. Use dd/mm/aaaa.", "error"); return; }

    const medidas = {};
    MEDIDAS.forEach(({ k }) => { medidas[k] = numOuNull(f.elements[k].value); });
    const temMedida = MEDIDAS.some(({ k }) => medidas[k] != null);
    const medInvalida = MEDIDAS.find(({ k }) => !f.elements[k].checkValidity());
    if (medInvalida) { mostrarAba(f, "medidas"); marcar(medInvalida.k, false); toast(`Valor de ${medInvalida.nome.toLowerCase()} fora do intervalo esperado.`, "error"); return; }

    const efeitos = $$("#efeitosChecks input:checked", f).map((c) => c.value).join(",");
    const intensidade = efeitos ? f.elements.intensidade.value : "";

    const vitais = {};
    VITAIS.forEach(({ k }) => { vitais[k] = numOuNull(f.elements[k].value); });
    const temVital = VITAIS.some(({ k }) => vitais[k] != null);
    const vitInvalido = VITAIS.find(({ k }) => !f.elements[k].checkValidity());
    if (vitInvalido) { mostrarAba(f, "exames"); marcar(vitInvalido.k, false); toast(`Valor de ${vitInvalido.nome.toLowerCase()} fora do intervalo esperado (${vitInvalido.min} a ${vitInvalido.max}).`, "error"); return; }
    if ((vitais.paSis == null) !== (vitais.paDia == null)) { mostrarAba(f, "exames"); toast("Informe a pressão completa: sistólica e diastólica.", "error"); return; }

    // Peso é obrigatório, exceto quando o registro tem só medidas, efeitos ou exames
    const pesoVazio = f.elements.peso.value === "";
    if ((pesoVazio && !temMedida && !efeitos && !temVital) || (!pesoVazio && !f.elements.peso.checkValidity())) {
      mostrarAba(f, "dados");
      marcar("peso", false);
      toast(pesoVazio ? "Informe o peso, uma medida, um efeito ou um exame." : "Peso fora do intervalo esperado.", "error");
      return;
    }

    const dados = {
      id: f.elements.id.value || undefined,
      pacienteId: f.elements.pacienteId.value,
      data: dataIso,
      peso: pesoVazio ? null : Number(f.elements.peso.value),
      doseMg: f.elements.doseMg.value === "" ? null : Number(f.elements.doseMg.value),
      ...medidas,
      ...vitais,
      efeitos,
      intensidade,
      observacao: f.elements.observacao.value.trim(),
    };
    await executar(() => Store.salvarRegistro(dados), "Registro salvo");
    $("#dlgRegistro").close();
    render();
  });

  // fechar modais
  $$("dialog").forEach((d) => {
    d.addEventListener("click", (e) => {
      if (d.id === "dlgSenha" && senhaObrigatoria) return;
      if (e.target.closest("[data-close]") || e.target === d) d.close();
    });
  });

  // ---------------------------------------------------------
  // Ações globais (delegação)
  // ---------------------------------------------------------
  document.addEventListener("click", async (e) => {
    const linha = e.target.closest("tr[data-href]");
    if (linha && !e.target.closest("a,button")) { location.hash = linha.dataset.href; return; }

    const el = e.target.closest("[data-action]");
    if (!el) return;
    const { action, id } = el.dataset;

    switch (action) {
      case "novo-paciente": abrirPaciente(); break;
      case "editar-paciente": abrirPaciente(id, el.dataset.aba); break;
      case "registrar": abrirRegistro({ pacienteId: id }); break;
      case "registrar-medidas": abrirRegistro({ pacienteId: id, aba: "medidas" }); break;
      case "registrar-efeitos": abrirRegistro({ pacienteId: id, aba: "efeitos" }); break;
      case "registrar-exames": abrirRegistro({ pacienteId: id, aba: "exames" }); break;
      case "registrar-compra": abrirCompra({ pacienteId: id }); break;
      case "editar-compra": abrirCompra({ compraId: id }); break;
      case "excluir-compra": {
        const c = Store.compras.find((x) => x.id === id);
        if (c && (await confirmar("Excluir compra?", `A compra de ${c.frascos} frasco(s) de ${mg(c.mgPorFrasco)} em ${fmtData(c.data)} será apagada e o saldo recalculado.`))) {
          try { await executar(() => Store.excluirCompra(id), "Compra excluída"); } catch { break; }
          render();
        }
        break;
      }
      case "link-paciente": abrirLink(id); break;
      case "novo-link":
      case "desativar-link": {
        const p = Store.paciente(linkPacienteId);
        if (!p) break;
        if (linkAtivo(p) && !(await confirmar(action === "novo-link" ? "Gerar novo link?" : "Desativar link?",
          "O link atual deixará de funcionar imediatamente. Se o paciente já o recebeu, ele não conseguirá mais enviar por ele.",
          action === "novo-link" ? "Gerar novo" : "Desativar"))) { abrirLink(p.id); break; }
        try {
          await executar(() => Store.definirLinkPaciente(p.id, action === "novo-link"), action === "novo-link" ? "Link gerado" : "Link desativado");
        } catch { break; }
        abrirLink(p.id);
        if (location.hash.startsWith("#/paciente/")) render();
        break;
      }
      case "copiar-link": {
        const inp = $("#linkUrl");
        try { await navigator.clipboard.writeText(inp.value); toast("Link copiado"); }
        catch { inp.select(); document.execCommand && document.execCommand("copy"); toast("Link selecionado: use Ctrl+C para copiar"); }
        break;
      }
      case "imprimir": window.print(); break;
      case "recarregar-historico": carregarHistorico(); break;
      case "backup-agora":
        try { mostrarBackup(await executar(() => Store.backupAgora(), "Backup criado no seu Google Drive")); } catch { /* erro já exibido */ }
        carregarHistorico();
        break;
      case "editar-registro": abrirRegistro({ registroId: id, aba: el.dataset.aba }); break;

      case "excluir-paciente": {
        const p = Store.paciente(id);
        const n = Store.registrosDe(id).length;
        if (await confirmar("Excluir paciente?", `${p.nome} e ${n} pesagem(ns) serão apagados permanentemente. Para apenas pausar o acompanhamento, edite e marque como Inativo.`)) {
          await executar(() => Store.excluirPaciente(id), "Paciente excluído");
          location.hash = "#/pacientes";
        }
        break;
      }
      case "excluir-registro": {
        const r = Store.registros.find((x) => x.id === id);
        if (await confirmar("Excluir pesagem?", `A pesagem de ${fmtData(r.data)} (${kg(r.peso)}) será apagada.`)) {
          await executar(() => Store.excluirRegistro(id), "Pesagem excluída");
          render();
        }
        break;
      }
      case "exemplo":
        await executar(() => Store.substituirTudo(gerarExemplo()), "Dados de exemplo carregados");
        location.hash = "#/painel";
        render();
        break;
      case "importar-locais": await importarDadosLocais(false); break;
      case "csv-resumo": exportarResumo(); break;
      case "csv-pesagens": exportarPesagens(); break;
      case "backup":
        baixar(`backup-controle-peso-${hoje()}.json`, JSON.stringify({ versao: 1, exportadoEm: new Date().toISOString(), ...Store.exportar() }, null, 2), "application/json");
        break;
      case "sair":
        await Store.logout();
        location.hash = "#/painel";
        mostrarLogin("Você saiu do sistema.", true);
        break;
      case "trocar-senha": abrirSenha(false); break;
      case "alterar-conexao":
        if (await confirmar("Alterar conexão?", "Você sairá do sistema para escolher outra forma de salvar os dados.", "Continuar")) {
          await Store.logout();
          mostrarLogin();
          abrirConfigAuth();
        }
        break;
      case "gerar-pin": {
        const inp = $("#formUsuario").elements.senha;
        inp.value = gerarPin();
        inp.focus();
        break;
      }
      case "novo-usuario": abrirUsuario(); break;
      case "editar-usuario": abrirUsuario(id); break;
      case "excluir-usuario": {
        const alvo = usuariosCache.find((x) => x.id === id);
        if (alvo && (await confirmar("Excluir usuário?", `${alvo.nome} (${alvo.usuario}) perderá o acesso. Os pacientes dele ficam visíveis só para administradores até você transferi-los (Editar paciente → Responsável). Para bloquear temporariamente, edite e marque como Bloqueado.`))) {
          await executar(() => Store.excluirUsuario(id), "Usuário excluído");
          carregarUsuarios();
        }
        break;
      }
    }
  });

  // ---------------------------------------------------------
  // Senhas
  // ---------------------------------------------------------
  // Senhas novas: somente números, 6 a 12 dígitos, sem sequências óbvias (mesma regra do servidor)
  const pinFraco = (s) => /^(\d)\1+$/.test(s) || "01234567890123456789".includes(s) || "98765432109876543210".includes(s);
  function validarSenhaForte(s) {
    if (!/^\d{6,12}$/.test(s || "")) throw new Error("A senha deve ter de 6 a 12 números (somente dígitos).");
    if (pinFraco(s)) throw new Error("Senha muito fácil (ex.: 123456, 111111). Escolha outra sequência de números.");
  }
  function gerarPin() {
    let s;
    do {
      s = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => String(b % 10)).join("");
    } while (pinFraco(s));
    return s;
  }

  // Campos só de números: remove qualquer outro caractere enquanto digita
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.hasAttribute("data-pin")) t.value = t.value.replace(/\D/g, "").slice(0, 12);
  }, true);

  // Login: alterna entre teclado numérico e teclado com letras (para senhas antigas com letras)
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-teclado]");
    if (!b) return;
    const inp = b.closest("form").elements.senha;
    const numerico = inp.getAttribute("inputmode") === "numeric";
    if (numerico) inp.removeAttribute("inputmode"); else inp.setAttribute("inputmode", "numeric");
    b.textContent = numerico ? "Usar teclado numérico" : "Minha senha tem letras";
    inp.focus();
  });

  // mostrar/ocultar senha
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ver-senha]");
    if (!b) return;
    const inp = b.parentElement.querySelector("input");
    const ver = inp.type === "password";
    inp.type = ver ? "text" : "password";
    b.setAttribute("aria-label", ver ? "Ocultar senha" : "Mostrar senha");
    b.innerHTML = ver ? ICON.olhoFechado : ICON.olho;
  });

  let senhaObrigatoria = false;

  function abrirSenha(obrigatoria) {
    senhaObrigatoria = obrigatoria;
    const f = $("#formSenha");
    f.reset();
    $("#senhaMsg").textContent = "";
    $("#senhaAviso").hidden = !obrigatoria;
    $("#senhaFechar").hidden = obrigatoria;
    $("#senhaCancelar").hidden = obrigatoria;
    $("#dlgSenha").showModal();
    setTimeout(() => f.elements.atual.focus(), 50);
  }

  $("#dlgSenha").addEventListener("cancel", (e) => { if (senhaObrigatoria) e.preventDefault(); });

  $("#formSenha").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const msg = $("#senhaMsg");
    msg.textContent = "";
    try {
      if (!f.elements.atual.value) throw new Error("Informe a senha atual.");
      validarSenhaForte(f.elements.nova.value);
      if (f.elements.nova.value !== f.elements.confirma.value) throw new Error("A confirmação não confere com a nova senha.");
      if (f.elements.nova.value === f.elements.atual.value) throw new Error("A nova senha deve ser diferente da atual.");
    } catch (err) {
      msg.textContent = err.message;
      return;
    }
    try {
      await executar(() => Store.trocarSenha(f.elements.atual.value, f.elements.nova.value), "Senha alterada");
      senhaObrigatoria = false;
      $("#dlgSenha").close();
    } catch (err) {
      msg.textContent = err.message;
    }
  });

  // ---------------------------------------------------------
  // Usuários (administrador, modo planilha)
  // ---------------------------------------------------------
  let usuariosCache = [];

  async function carregarUsuarios() {
    const el = $("#listaUsuarios");
    if (!el) return;
    el.innerHTML = `<p class="muted">Carregando…</p>`;
    try {
      usuariosCache = await Store.listarUsuarios();
    } catch (err) {
      if (err.code === "AUTH") { mostrarLogin(err.message); return; }
      el.innerHTML = `<p class="hint hint--error">${esc(err.message)}</p>`;
      return;
    }
    const eu = Store.usuario;
    el.innerHTML = `<div class="list">${usuariosCache
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
      .map((u) => `
        <div class="list__item">
          <span class="avatar">${esc(iniciais(u.nome))}</span>
          <span class="grow"><b>${esc(u.nome)}${u.id === eu.id ? ' <span class="tag">você</span>' : ""}</b>
            <small>${esc(u.usuario)} · ${u.perfil === "admin" ? "Administrador" : "Equipe"}${u.trocarSenha ? " · aguardando 1º acesso" : ""}</small></span>
          ${u.ativo ? "" : `<span class="badge badge--off">Bloqueado</span>`}
          <button class="icon-btn" data-action="editar-usuario" data-id="${esc(u.id)}" aria-label="Editar ${esc(u.nome)}">${ICON.edit}</button>
          ${u.id === eu.id ? "" : `<button class="icon-btn" data-action="excluir-usuario" data-id="${esc(u.id)}" aria-label="Excluir ${esc(u.nome)}">${ICON.trash}</button>`}
        </div>`).join("")}</div>`;
  }

  function abrirUsuario(id) {
    const f = $("#formUsuario");
    f.reset();
    const u = id ? usuariosCache.find((x) => x.id === id) : null;
    const proprio = u && u.id === Store.usuario.id;
    $("#dlgUsuarioTitle").textContent = u ? "Editar usuário" : "Novo usuário";
    f.elements.id.value = u ? u.id : "";
    f.elements.nome.value = u ? u.nome : "";
    f.elements.usuario.value = u ? u.usuario : "";
    f.elements.usuario.disabled = !!u;
    f.elements.perfil.value = u ? u.perfil : "equipe";
    f.elements.ativo.value = u ? String(u.ativo) : "true";
    f.elements.perfil.disabled = f.elements.ativo.disabled = !!proprio;
    $("#usuarioSenhaLabel").textContent = u ? "Nova senha (deixe em branco para manter)" : "Senha provisória";
    $("#dlgUsuario").showModal();
    setTimeout(() => f.elements.nome.focus(), 50);
  }

  $("#formUsuario").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const novo = !f.id.value;
    try {
      if (!f.nome.value.trim()) throw new Error("Informe o nome.");
      if (novo && !/^[a-z0-9._-]{3,30}$/.test(f.usuario.value.trim().toLowerCase()))
        throw new Error("Usuário: 3 a 30 caracteres, só letras minúsculas, números, ponto, hífen ou sublinhado.");
      if (novo || f.senha.value) validarSenhaForte(f.senha.value);
    } catch (err) {
      toast(err.message, "error");
      return;
    }
    const dados = {
      id: f.id.value || undefined,
      nome: f.nome.value.trim(),
      usuario: f.usuario.value.trim().toLowerCase(),
      perfil: f.perfil.value,
      ativo: f.ativo.value === "true",
      senha: f.senha.value || undefined,
    };
    try {
      await executar(() => Store.salvarUsuario(dados), novo ? "Usuário criado" : "Usuário atualizado");
    } catch { return; }
    $("#dlgUsuario").close();
    carregarUsuarios();
  });

  // ---------------------------------------------------------
  // Tela de login
  // ---------------------------------------------------------
  const URL_RE = /^https:\/\/script\.google\.com\/.+\/exec$/;

  function authMsg(txt, ok = false) {
    const el = $("#authMsg");
    el.textContent = txt || "";
    el.classList.toggle("is-ok", ok);
  }

  // tipo: "pin" = só números (senha nova) · "login" = teclado numérico, mas aceita letras (senhas antigas)
  const campoSenha = (name, rotulo, auto, tipo = "login") =>
    `<label class="f pass"><span>${rotulo}</span><input type="password" name="${name}" autocomplete="${auto}" inputmode="numeric" ${tipo === "pin" ? 'data-pin maxlength="12"' : ""} required />` +
    `<button type="button" class="icon-btn" data-ver-senha aria-label="Mostrar senha">${ICON.olho}</button></label>`;

  function mostrarLogin(msg = "", ok = false) {
    document.body.classList.add("is-locked");
    $$("dialog[open]").forEach((d) => { if (d.id !== "dlgConfirm") d.close(); });
    senhaObrigatoria = false;
    pararInatividade();

    $("#authCfg").hidden = true;
    $("#authPainel").hidden = false;
    $("#authCfgBtn").parentElement.hidden = false;
    const c = Store.config;
    $("#authModo").textContent = c.modo === "sheets" ? "Planilha Google" : "Dados neste navegador";

    if (c.modo === "sheets" && !c.url) { abrirConfigAuth(); authMsg(msg, ok); return; }

    const f = $("#authForm");
    if (c.modo === "sheets") {
      $("#authTitle").textContent = "Entrar";
      $("#authSub").textContent = "Use o usuário e a senha fornecidos pelo administrador.";
      f.dataset.tipo = "login";
      f.innerHTML = `
        <label class="f"><span>Usuário</span><input name="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" required /></label>
        ${campoSenha("senha", "Senha", "current-password")}
        <button class="btn btn--primary btn--block" type="submit">Entrar</button>
        <button type="button" class="link" data-teclado style="align-self:center">Minha senha tem letras</button>`;
    } else if (!Store.temSenhaLocal()) {
      $("#authTitle").textContent = "Crie uma senha";
      $("#authSub").textContent = "Ela protege os dados salvos neste navegador. Se esquecer, será preciso apagar os dados locais.";
      f.dataset.tipo = "criar";
      f.innerHTML = `
        ${campoSenha("senha", "Nova senha (só números)", "new-password", "pin")}
        ${campoSenha("confirma", "Confirmar senha", "new-password", "pin")}
        <p class="hint">De 6 a 12 números. Evite sequências óbvias como 123456.</p>
        <button class="btn btn--primary btn--block" type="submit">Criar senha e entrar</button>`;
    } else {
      $("#authTitle").textContent = "Entrar";
      $("#authSub").textContent = "Digite a senha deste navegador.";
      f.dataset.tipo = "local";
      f.innerHTML = `
        ${campoSenha("senha", "Senha", "current-password")}
        <button class="btn btn--primary btn--block" type="submit">Entrar</button>
        <button type="button" class="link" id="authEsqueci" style="align-self:center">Esqueci a senha</button>`;
    }
    authMsg(msg, ok);
    setTimeout(() => { const i = $("input", f); if (i) i.focus(); }, 50);
  }

  $("#authForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const el = f.elements;
    const btn = $("button[type=submit]", f);
    const rotulo = btn.textContent;
    authMsg("");
    btn.disabled = true;
    btn.textContent = "Aguarde…";
    try {
      if (f.dataset.tipo === "login") {
        if (!el.usuario.value.trim() || !el.senha.value) throw new Error("Informe usuário e senha.");
        await Store.login(el.usuario.value.trim().toLowerCase(), el.senha.value);
      } else if (f.dataset.tipo === "criar") {
        validarSenhaForte(el.senha.value);
        if (el.senha.value !== el.confirma.value) throw new Error("As senhas não conferem.");
        await Store.criarSenhaLocal(el.senha.value);
      } else {
        await Store.entrarLocal(el.senha.value);
      }
      await entrarNoSistema();
    } catch (err) {
      authMsg(err.message);
      if (el.senha) { el.senha.value = ""; el.senha.focus(); }
    } finally {
      btn.disabled = false;
      btn.textContent = rotulo;
    }
  });

  $("#authForm").addEventListener("click", async (e) => {
    if (e.target.id !== "authEsqueci") return;
    const ok = await confirmar(
      "Apagar dados deste navegador?",
      "A senha local não pode ser recuperada. Para criar uma nova, todos os pacientes e pesagens salvos neste navegador serão apagados. Se tiver um backup (.json), você poderá restaurá-lo depois.",
      "Apagar e recomeçar"
    );
    if (!ok) return;
    Store.apagarTudoLocal();
    mostrarLogin("Dados locais apagados. Crie uma nova senha.", true);
  });

  // configuração de conexão a partir da tela de login
  let authModoSel = "sheets";
  function atualizarCfgAuth() {
    $$("[data-auth-modo]").forEach((b) => b.classList.toggle("is-active", b.dataset.authModo === authModoSel));
    $("#authCfgUrl").hidden = authModoSel !== "sheets";
    $("#authCfgLocal").hidden = authModoSel !== "local";
  }
  function abrirConfigAuth() {
    const c = Store.config;
    authModoSel = c.modo;
    $("#authPainel").hidden = true;
    $("#authCfg").hidden = false;
    $("#authCfgBtn").parentElement.hidden = true;
    $("#authCfg").elements.url.value = c.url || Store.urlPadrao;
    $('[data-auth-modo="local"]').hidden = !Store.permiteLocal;
    if (!Store.permiteLocal) authModoSel = "sheets";
    atualizarCfgAuth();
    authMsg("");
  }
  $$("[data-auth-modo]").forEach((b) => b.addEventListener("click", () => { authModoSel = b.dataset.authModo; atualizarCfgAuth(); }));
  $("#authCfgBtn").addEventListener("click", abrirConfigAuth);
  $("#authCfgVoltar").addEventListener("click", () => {
    if (Store.modo === "sheets" && !Store.config.url) { authMsg("Informe a URL ou escolha “Neste navegador”."); return; }
    mostrarLogin();
  });
  $("#authCfg").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (authModoSel === "local") {
      Store.salvarConfig({ modo: "local" });
      mostrarLogin();
      return;
    }
    const url = e.target.elements.url.value.trim();
    if (!URL_RE.test(url)) { authMsg("A URL deve começar com https://script.google.com/ e terminar em /exec."); return; }
    authMsg("Testando conexão…", true);
    try {
      const r = await Store.ping(url);
      Store.salvarConfig({ modo: "sheets", url });
      mostrarLogin(r.temUsuarios ? "Conexão OK. Entre com seu usuário." : "Conectado, mas não há usuários. Execute a função “configurar” no Apps Script.", r.temUsuarios);
    } catch (err) {
      authMsg(err.message);
    }
  });

  async function entrarNoSistema() {
    $("#loading").hidden = false;
    try {
      await Store.carregar();
      usuariosCache = [];
      if (ehAdminNuvem()) {
        try { usuariosCache = await Store.listarUsuarios(); } catch { /* nomes dos responsáveis são só exibição */ }
      }
    } finally {
      $("#loading").hidden = true;
    }
    document.body.classList.remove("is-locked");
    authMsg("");
    atualizarSync();
    atualizarUsuario();
    reiniciarInatividade();
    render();

    const u = Store.usuario;
    if (Store.modo !== "sheets") return;
    if (u.trocarSenha) { abrirSenha(true); return; }

    // Dados antigos do modo local neste navegador → oferecer importação para a planilha
    if (Store.dadosLocaisSalvos().pacientes.length) await importarDadosLocais(true);
  }

  async function importarDadosLocais(automatico) {
    const locais = Store.dadosLocaisSalvos();
    if (!locais.pacientes.length) { toast("Não há dados antigos salvos neste navegador."); return; }
    const nomes = locais.pacientes.slice(0, 5).map((p) => p.nome).join(", ") + (locais.pacientes.length > 5 ? "…" : "");
    const ok = await confirmar(
      "Importar dados deste aparelho?",
      `${automatico ? "Encontrei" : "Há"} ${locais.pacientes.length} paciente(s) (${nomes}) e ${locais.registros.length} registro(s) salvos neste navegador antes da conexão com a planilha. ` +
        "Trazer para a planilha? Nada do que já está na planilha será apagado; os pacientes importados ficam sob sua responsabilidade.",
      "Importar"
    );
    if (!ok) return;
    let r;
    try {
      r = await executar(() => Store.importarLocais());
    } catch { return; }
    Store.apagarDadosLocais();
    toast(r.pacientes || r.registros
      ? `Importado: ${r.pacientes} paciente(s) e ${r.registros} registro(s).`
      : "Esses dados já estavam na planilha. Nada novo para importar.");
    render();
  }

  // ---------------------------------------------------------
  // Saída automática por inatividade
  // ---------------------------------------------------------
  const INATIVIDADE_MS = 30 * 60 * 1000;
  let timerInativo = null;
  function pararInatividade() { clearTimeout(timerInativo); }
  function reiniciarInatividade() {
    if (document.body.classList.contains("is-locked")) return;
    clearTimeout(timerInativo);
    timerInativo = setTimeout(async () => {
      await Store.logout();
      mostrarLogin("Você saiu automaticamente após 30 minutos sem uso.");
    }, INATIVIDADE_MS);
  }
  const atividade = debounce(reiniciarInatividade, 1000);
  ["pointerdown", "keydown", "scroll", "touchstart"].forEach((ev) => document.addEventListener(ev, atividade, { passive: true }));

  document.addEventListener("keydown", (e) => {
    const linha = e.target.closest && e.target.closest("tr[data-href]");
    if (linha && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); location.hash = linha.dataset.href; }
  });

  // ---------------------------------------------------------
  // Roteador
  // ---------------------------------------------------------
  function render() {
    if (document.body.classList.contains("is-locked")) return;
    const [rota, param] = (location.hash.replace(/^#\/?/, "") || "painel").split("/");
    graficoAtual = null;
    const menu = rota === "paciente" || rota === "relatorio" ? "pacientes" : rota;
    document.body.classList.toggle("modo-relatorio", rota === "relatorio");
    $$(".menu a").forEach((a) => {
      const ativo = a.dataset.route === menu;
      a.classList.toggle("is-active", ativo);
      if (ativo) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });

    switch (rota) {
      case "pacientes": telaPacientes(); break;
      case "paciente": telaPaciente(decodeURIComponent(param || "")); break;
      case "relatorio": telaRelatorio(decodeURIComponent(param || "")); break;
      case "resultados": telaResultados(); break;
      case "registrar": telaRegistrar(); break;
      case "config": telaConfig(); break;
      default: telaPainel();
    }
  }

  window.addEventListener("hashchange", () => { render(); window.scrollTo(0, 0); $("#view").focus({ preventScroll: true }); });
  window.addEventListener("resize", debounce(() => graficoAtual && graficoAtual(), 200));
  // App instalável (ícone na tela inicial, tela cheia). Só no site publicado (https).
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }

  // Redesenha os gráficos na largura da folha ao imprimir (e volta depois)
  window.addEventListener("beforeprint", () => graficoAtual && graficoAtual());
  window.addEventListener("afterprint", () => graficoAtual && graficoAtual());

  // ---------------------------------------------------------
  // Início
  // ---------------------------------------------------------
  (async () => {
    Store.carregarConfig();
    if (!Store.autenticado()) { mostrarLogin(); return; }
    try {
      await entrarNoSistema();
    } catch (err) {
      mostrarLogin(err.message);
    }
  })();
})();
