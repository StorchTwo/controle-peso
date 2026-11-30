// ==========================================================
// Página do paciente: envio de peso/dose/efeitos pelo link pessoal (sem login).
// O link só ENVIA: o servidor nunca devolve dados do paciente além do primeiro nome.
// ==========================================================
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const URL_API = Store.urlPadrao;
  const token = new URLSearchParams(location.hash.replace(/^#/, "")).get("t") || "";

  const EFEITOS = [
    ["nausea", "Enjoo / náusea"], ["vomito", "Vômito"], ["constipacao", "Intestino preso"], ["diarreia", "Diarreia"],
    ["refluxo", "Azia / refluxo"], ["dor_abdominal", "Dor na barriga"], ["sem_apetite", "Falta de apetite"],
    ["fadiga", "Cansaço"], ["tontura", "Tontura"], ["reacao_local", "Reação no local da aplicação"],
  ];

  function mostrar(id) {
    ["estadoCarregando", "estadoInvalido", "formEnvio", "estadoEnviado"].forEach((x) => { $("#" + x).hidden = x !== id; });
    window.scrollTo(0, 0);
  }

  async function api(action, payload) {
    const res = await fetch(URL_API, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, payload }),
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || "Não foi possível enviar.");
    return json.data;
  }

  // Datas: hoje e os 6 dias anteriores, em dd/mm
  function opcoesData() {
    const sel = $("#campoData");
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
      const iso = d.toISOString().slice(0, 10);
      const br = iso.slice(8, 10) + "/" + iso.slice(5, 7);
      const nome = i === 0 ? "Hoje" : i === 1 ? "Ontem" : new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long" });
      out.push(`<option value="${iso}">${nome.charAt(0).toUpperCase() + nome.slice(1)} (${br})</option>`);
    }
    sel.innerHTML = out.join("");
  }

  $("#envioEfeitos").innerHTML = EFEITOS.map(([k, nome]) =>
    `<label class="check"><input type="checkbox" value="${k}" /><span>${nome}</span></label>`).join("");
  $("#envioEfeitos").addEventListener("change", () => {
    $("#campoIntensidade").hidden = !document.querySelector("#envioEfeitos input:checked");
  });

  $("#formEnvio").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const erro = $("#envioErro");
    erro.textContent = "";
    const peso = f.peso.value.replace(",", ".");
    if (!peso || isNaN(Number(peso)) || Number(peso) < 20 || Number(peso) > 400) {
      erro.textContent = "Informe seu peso em kg (ex.: 82,4).";
      f.peso.focus();
      return;
    }
    const efeitos = [...document.querySelectorAll("#envioEfeitos input:checked")].map((c) => c.value);
    if (f.dose.value === "esquecida") efeitos.push("esquecida");
    const dados = {
      data: f.data.value,
      peso,
      doseMg: f.dose.value && f.dose.value !== "esquecida" ? f.dose.value : "",
      cintura: f.cintura.value.replace(",", "."),
      efeitos: efeitos.join(","),
      intensidade: efeitos.some((k) => k !== "esquecida") ? f.intensidade.value : "",
      observacao: f.observacao.value.trim(),
    };
    const botao = $(".envio__botao");
    botao.disabled = true;
    botao.textContent = "Enviando…";
    try {
      await api("envioPaciente", { token, dados });
      mostrar("estadoEnviado");
    } catch (err) {
      erro.textContent = err.message;
    } finally {
      botao.disabled = false;
      botao.textContent = "Enviar para a equipe";
    }
  });

  $("#enviarOutro").addEventListener("click", () => {
    $("#formEnvio").reset();
    $("#campoIntensidade").hidden = true;
    opcoesData();
    mostrar("formEnvio");
  });

  (async () => {
    if (!/^[a-f0-9]{32}$/.test(token)) { mostrar("estadoInvalido"); return; }
    try {
      const info = await api("linkInfo", { token });
      if (!info.valido) { mostrar("estadoInvalido"); return; }
      $("#saudacao").textContent = `Olá, ${info.primeiroNome}!`;
      $("#msgEnviado").textContent = `Obrigado, ${info.primeiroNome}! A equipe já pode ver o seu registro.`;
      opcoesData();
      if (info.dose != null && $(`#campoDose option[value="${String(info.dose)}"]`)) $("#campoDose").value = String(info.dose);
      mostrar("formEnvio");
    } catch {
      $("#estadoInvalido h1").textContent = "Sem conexão";
      $("#estadoInvalido p").textContent = "Não foi possível verificar o link. Confira a internet e tente de novo.";
      mostrar("estadoInvalido");
    }
  })();
})();
