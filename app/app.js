"use strict";
/* Mola · pilates e fisioterapia
   Toda informação vinda do banco passa por esc() antes de ir para a tela. */

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pad = (n) => String(n).padStart(2, "0");
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const CATEG = [["pilates", "Pilates"], ["fisioterapia", "Fisioterapia"], ["lpf", "LPF / hipopressivos"], ["terapia_manual", "Terapia manual"]];
const TIPOS = [["turma", "Turma (vários aparelhos)"], ["individual", "Sessão individual"], ["avaliacao", "Avaliação"]];
const APARELHOS = ["Reformer", "Cadillac", "Chair", "Barrel", "Mat / solo", "Sala"];
const NIVEIS = ["", "Iniciante", "Intermediário", "Avançado"];
const ORIGENS = ["Anúncio", "Instagram", "Indicação", "WhatsApp", "Google", "Outro"];
const PAPEIS = [["dono", "Dona do estúdio"], ["fisio", "Fisioterapeuta / instrutora"], ["recepcao", "Recepção"]];
const ETAPAS = [["pediu", "Pediu horário"], ["confirmada", "Confirmada"], ["veio", "Veio na avaliação"], ["fechou", "Fechou"], ["nao_fechou", "Não fechou"]];
const nomeDe = (lista, v) => (lista.find((x) => x[0] === v) || [v, v])[1];

let sb = null;
const E = { user: null, admin: false, estudios: [], papeis: {}, estudio: null, semana: 0, aulaSel: null };
const EID = () => E.estudio && E.estudio.id;
const papel = () => (E.papeis[EID()] || (E.admin ? "admin" : null));

/* ---------- datas ---------- */
const hoje0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const inicioSemana = (off) => { const d = hoje0(); return addDias(d, -((d.getDay() + 6) % 7) + 7 * off); };
const hhmm = (d) => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const ddmm = (d) => new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const isoData = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dataBR = (s) => (s ? s.split("-").reverse().join("/") : "—");
const diasAte = (s) => Math.round((new Date(s + "T00:00:00") - hoje0()) / 86400000);

/* ---------- utilidades ---------- */
async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
function msgErro(e) {
  const m = (e && e.message) || String(e);
  if (/aparelho_num/.test(m)) return "Esse aparelho já está ocupado nesta aula.";
  if (/duplicate key/.test(m)) return "Essa aluna já está nesta aula.";
  if (/row-level security|permission denied|Só o administrador/.test(m)) return "Você não tem permissão para isso.";
  if (/Invalid login/.test(m)) return "E-mail ou senha incorretos.";
  if (/Failed to fetch|NetworkError/.test(m)) return "Sem conexão. Confira a internet e tente de novo.";
  return m;
}
let avisoT;
function aviso(t) { const a = $("#aviso"); a.textContent = t; a.hidden = false; clearTimeout(avisoT); avisoT = setTimeout(() => (a.hidden = true), 2600); }
function falha(e) { console.error(e); aviso(msgErro(e)); }

/* ---------- janela de formulário ---------- */
function campoHTML(c) {
  const id = "m_" + c.id, v = c.valor ?? "", req = c.req ? " required" : "";
  if (c.tipo === "select") {
    return `<label>${esc(c.rot)}<select id="${id}" name="${id}"${req}>${c.opcoes.map((o) => {
      const [val, lab] = Array.isArray(o) ? o : [o, o || "—"];
      return `<option value="${esc(val)}"${String(val) === String(v) ? " selected" : ""}>${esc(lab)}</option>`;
    }).join("")}</select></label>`;
  }
  if (c.tipo === "textarea") return `<label>${esc(c.rot)}<textarea id="${id}" name="${id}"${req}>${esc(v)}</textarea></label>`;
  const extra = (c.min != null ? ` min="${c.min}"` : "") + (c.max != null ? ` max="${c.max}"` : "") + (c.passo ? ` step="${c.passo}"` : "");
  return `<label>${esc(c.rot)}<input id="${id}" name="${id}" type="${c.tipo || "text"}" value="${esc(v)}"${req}${extra}${c.max_len ? ` maxlength="${c.max_len}"` : ""}></label>`;
}
function modal(titulo, campos, salvar, botao = "Salvar", texto = "") {
  const f = $("#modal-form"), d = $("#modal");
  f.innerHTML = `<h2>${esc(titulo)}</h2>${texto ? `<p class="sub">${esc(texto)}</p>` : ""}${campos.map(campoHTML).join("")}
    <p class="erro" id="modal-erro" role="alert"></p>
    <div class="botoes"><button class="btn sec" type="button" id="modal-cancel">Cancelar</button><button class="btn" type="submit">${esc(botao)}</button></div>`;
  $("#modal-cancel").onclick = () => { d.close(); render(); };
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const vals = {};
    campos.forEach((c) => (vals[c.id] = f.elements["m_" + c.id].value.trim()));
    const b = f.querySelector('[type="submit"]');
    b.disabled = true;
    try { await salvar(vals); d.close(); render(); }
    catch (e) { $("#modal-erro").textContent = msgErro(e); }
    finally { b.disabled = false; }
  };
  d.showModal();
  const primeiro = f.querySelector("input,select,textarea");
  if (primeiro) primeiro.focus();
}
const nulo = (v) => (v === "" ? null : v);

/* ---------- entrada ---------- */
function mostrarLogin(msg) {
  $("#tela-app").hidden = true;
  $("#tela-login").hidden = false;
  $("#login-erro").textContent = msg || "";
}

async function iniciar() {
  if (!window.CONFIG || !/^https:\/\//.test(CONFIG.url)) { mostrarLogin("Sistema ainda não configurado (config.js)."); $("#login-btn").disabled = true; return; }
  sb = supabase.createClient(CONFIG.url, CONFIG.chave, { auth: { persistSession: true, autoRefreshToken: true } });
  $("#form-login").onsubmit = async (ev) => {
    ev.preventDefault();
    const b = $("#login-btn"); b.disabled = true; $("#login-erro").textContent = "";
    const { data, error } = await sb.auth.signInWithPassword({ email: $("#login-email").value.trim(), password: $("#login-senha").value });
    b.disabled = false;
    if (error) { $("#login-erro").textContent = msgErro(error); return; }
    $("#login-senha").value = "";
    entrar(data.user);
  };
  $("#sair").onclick = async () => { await sb.auth.signOut(); E.user = null; mostrarLogin(); };
  sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") mostrarLogin(); });
  const { data: { session } } = await sb.auth.getSession();
  if (session) entrar(session.user); else mostrarLogin();
}

async function entrar(user) {
  E.user = user;
  try {
    const [adm, ests, mems] = await Promise.all([
      q(sb.from("admins").select("user_id").eq("user_id", user.id)),
      q(sb.from("estudios").select("id,nome,cidade").order("nome")),
      q(sb.from("membros").select("estudio_id,papel").eq("user_id", user.id)),
    ]);
    E.admin = adm.length > 0;
    E.estudios = ests;
    E.papeis = Object.fromEntries(mems.map((m) => [m.estudio_id, m.papel]));
  } catch (e) { mostrarLogin(msgErro(e)); return; }
  if (!E.admin && !E.estudios.length) { await sb.auth.signOut(); mostrarLogin("Sua conta ainda não está ligada a nenhum estúdio. Fale com o administrador."); return; }
  let salvo = null; try { salvo = localStorage.getItem("mola-estudio"); } catch (e) {}
  E.estudio = E.estudios.find((x) => x.id === salvo) || E.estudios[0] || null;
  $("#tela-login").hidden = true;
  $("#tela-app").hidden = false;
  $("#pe-email").textContent = user.email;
  $("#grupo-admin").hidden = $("#menu-admin").hidden = !E.admin;
  $("#topo-data").textContent = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  topo();
  if (!location.hash) location.hash = E.estudio ? "hoje" : "admin";
  render();
}

function topo() {
  const t = $("#topo-estudio");
  if (!E.estudios.length) { t.innerHTML = `<span class="rot">Nenhum estúdio cadastrado</span>`; return; }
  t.innerHTML = `<select id="sel-estudio" aria-label="Estúdio">${E.estudios.map((x) => `<option value="${esc(x.id)}"${x.id === EID() ? " selected" : ""}>${esc(x.nome)}</option>`).join("")}</select>`;
  $("#sel-estudio").onchange = (ev) => {
    E.estudio = E.estudios.find((x) => x.id === ev.target.value); E.aulaSel = null;
    try { localStorage.setItem("mola-estudio", EID()); } catch (e) {}
    render();
  };
}

/* ---------- rotas ---------- */
const VIEWS = { hoje: vHoje, agenda: vAgenda, avaliacoes: vAvaliacoes, alunas: vAlunas, aluna: vAluna, servicos: vServicos, admin: vAdmin };
async function render() {
  if (!E.user) return;
  let [v, arg] = location.hash.slice(1).split("/");
  if (!VIEWS[v]) v = "hoje";
  if (v === "admin" && !E.admin) v = "hoje";
  if (v !== "admin" && !E.estudio) v = "admin";
  document.querySelectorAll("#menu a").forEach((a) => a.classList.toggle("on", a.dataset.v === v || (v === "aluna" && a.dataset.v === "alunas")));
  const C = $("#conteudo");
  C.onclick = C.onchange = C.oninput = null;
  C.innerHTML = `<p class="vazio">Carregando…</p>`;
  try { await VIEWS[v](C, arg); } catch (e) { C.innerHTML = `<div class="bloco"><h2>Não foi possível carregar</h2><p class="erro">${esc(msgErro(e))}</p></div>`; console.error(e); }
}
window.addEventListener("hashchange", render);

/* ================= HOJE ================= */
async function vHoje(C) {
  const ini = hoje0(), fim = addDias(ini, 1);
  const [aulas, leads, saldos, alunas] = await Promise.all([
    q(sb.from("aulas").select("id,inicio,nivel,capacidade,cancelada,servicos(nome,tipo),reservas(status,alunas(nome))").eq("estudio_id", EID()).gte("inicio", ini.toISOString()).lt("inicio", fim.toISOString()).order("inicio")),
    q(sb.from("leads").select("id,nome,servico,horario,anuncio,origem,etapa").eq("estudio_id", EID()).in("etapa", ["pediu", "confirmada"]).gte("horario", ini.toISOString()).lt("horario", fim.toISOString()).order("horario")),
    q(sb.from("planos_saldo").select("id,aluna_id,nome,aulas_total,usadas,vencimento").eq("estudio_id", EID()).eq("ativo", true)),
    q(sb.from("alunas").select("id,nome").eq("estudio_id", EID())),
  ]);
  const nome = Object.fromEntries(alunas.map((a) => [a.id, a.nome]));
  const turmas = aulas.filter((a) => !a.cancelada && a.servicos?.tipo === "turma");
  const cap = turmas.reduce((s, a) => s + a.capacidade, 0);
  const oc = turmas.reduce((s, a) => s + a.reservas.length, 0);
  const pct = cap ? Math.round((oc / cap) * 100) : 0;
  const atencao = saldos.filter((p) => p.aulas_total - p.usadas <= 2 || diasAte(p.vencimento) <= 5)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const agora = Date.now();

  C.innerHTML = `
  <div class="hero">
    <div><p class="rot">Hoje</p><h1>${cap ? `O estúdio está ${pct}% ocupado.` : aulas.length ? "Hoje só há atendimentos individuais." : "Nenhuma aula marcada hoje."}</h1></div>
    <div class="nums">
      <div><b>${aulas.filter((a) => !a.cancelada).length}</b><span>aulas e sessões</span></div>
      <div><b>${oc}/${cap}</b><span>aparelhos ocupados nas turmas</span></div>
      <div><b>${leads.length}</b><span>avaliações hoje</span></div>
      <div><b>${atencao.length}</b><span>planos para renovar</span></div>
    </div>
  </div>
  <div class="cols">
    <div class="bloco"><div class="cab"><h2>Aulas de hoje</h2><a href="#agenda">Abrir agenda</a></div>
      <div class="linhas">${aulas.length ? aulas.map((a) => `
        <div><span><b>${hhmm(a.inicio)}</b> · ${esc(a.servicos?.nome)}${a.nivel ? " · " + esc(a.nivel) : ""}
          ${new Date(a.inicio) <= agora && agora - new Date(a.inicio) < 3600000 ? ' <span class="pill al">agora</span>' : ""}
          <small>${a.cancelada ? "Cancelada" : a.reservas.length ? esc(a.reservas.map((r) => r.alunas?.nome).join(", ")) : "Ninguém agendado"}</small></span>
          <span class="pill">${a.reservas.length}/${a.capacidade}</span></div>`).join("") : `<p class="vazio">Sem aulas hoje. Crie aulas na agenda.</p>`}</div>
    </div>
    <div class="bloco"><div class="cab"><h2>Avaliações de hoje</h2><a href="#avaliacoes">Funil</a></div>
      <div class="linhas">${leads.length ? leads.map((l) => `
        <div><span><b>${esc(l.nome)}</b><small>${hhmm(l.horario)} · ${esc(l.servico || "Avaliação")}${l.anuncio ? " · anúncio " + esc(l.anuncio) : l.origem ? " · " + esc(l.origem) : ""}</small></span>
        <span class="pill ${l.etapa === "pediu" ? "al" : ""}">${esc(nomeDe(ETAPAS, l.etapa))}</span></div>`).join("") : `<p class="vazio">Nenhuma avaliação marcada para hoje.</p>`}</div>
      <h2>Planos para renovar</h2>
      <div class="linhas">${atencao.length ? atencao.map((p) => `
        <div><span><a href="#aluna/${esc(p.aluna_id)}"><b>${esc(nome[p.aluna_id] || "Aluna")}</b></a><small>${esc(p.nome)} · restam ${Math.max(0, p.aulas_total - p.usadas)} · vence ${dataBR(p.vencimento)}</small></span>
        <span class="pill al">Renovar</span></div>`).join("") : `<p class="vazio">Nenhum plano acabando.</p>`}</div>
    </div>
  </div>`;
}

/* ================= AGENDA ================= */
async function vAgenda(C) {
  const ini = inicioSemana(E.semana), fim = addDias(ini, 7);
  const [aulas, servicos] = await Promise.all([
    q(sb.from("aulas").select("id,inicio,nivel,instrutora,capacidade,cancelada,servicos(nome,tipo,aparelho),reservas(id)").eq("estudio_id", EID()).gte("inicio", ini.toISOString()).lt("inicio", fim.toISOString()).order("inicio")),
    q(sb.from("servicos").select("id,nome,tipo,capacidade").eq("estudio_id", EID()).eq("ativo", true).order("nome")),
  ]);
  const turmas = aulas.filter((a) => !a.cancelada && a.servicos?.tipo === "turma");
  const livres = turmas.reduce((s, a) => s + Math.max(0, a.capacidade - a.reservas.length), 0);
  const hj = isoData(hoje0());

  C.innerHTML = `
  <div class="cab">
    <div><p class="rot">Agenda</p><h1>Semana de ${ddmm(ini)} a ${ddmm(addDias(ini, 6))}</h1>
      <p class="sub">${turmas.length ? `${livres} aparelhos livres nas turmas desta semana.` : "Clique numa aula para ver os aparelhos e marcar a presença."}</p></div>
    <div class="acoes-topo">
      <button class="btn sec peq" data-a="ant">‹ Anterior</button><button class="btn sec peq" data-a="hoje">Esta semana</button><button class="btn sec peq" data-a="prox">Próxima ›</button>
      <button class="btn azul peq" data-a="nova" ${servicos.length ? "" : "disabled"}>Nova aula</button>
    </div>
  </div>
  ${servicos.length ? "" : `<p class="trava">Antes de criar aulas, cadastre as aulas e serviços do estúdio em <a href="#servicos">Aulas e serviços</a>.</p>`}
  <div class="semana">${[0, 1, 2, 3, 4, 5, 6].map((i) => {
    const d = addDias(ini, i), dia = aulas.filter((a) => isoData(new Date(a.inicio)) === isoData(d));
    return `<div class="dia${isoData(d) === hj ? " hj" : ""}"><h3>${DIAS[d.getDay()]}<b>${pad(d.getDate())}</b></h3>${dia.map((a) => {
      const t = a.servicos?.tipo || "turma", cheia = a.reservas.length >= a.capacidade;
      return `<button class="aula ${t}${a.cancelada ? " cancelada" : ""}${cheia && t === "turma" ? " cheia" : ""}${a.id === E.aulaSel ? " sel" : ""}" data-aula="${esc(a.id)}">
        <span class="h">${hhmm(a.inicio)}</span><b>${esc(a.servicos?.nome)}</b>${a.nivel ? `<span>${esc(a.nivel)}</span>` : ""}
        <span class="oc">${a.cancelada ? "cancelada" : (cheia && t === "turma" ? "cheia · " : "") + a.reservas.length + "/" + a.capacidade}</span></button>`;
    }).join("") || `<span class="mut">—</span>`}</div>`;
  }).join("")}</div>
  <div id="painel-aula"></div>`;

  C.onclick = async (ev) => {
    const b = ev.target.closest("[data-a],[data-aula]"); if (!b) return;
    if (b.dataset.aula) { E.aulaSel = b.dataset.aula; C.querySelectorAll(".aula").forEach((x) => x.classList.toggle("sel", x === b)); painelAula(E.aulaSel); return; }
    const a = b.dataset.a;
    if (a === "ant") { E.semana--; E.aulaSel = null; render(); }
    if (a === "prox") { E.semana++; E.aulaSel = null; render(); }
    if (a === "hoje") { E.semana = 0; render(); }
    if (a === "nova") novaAula(servicos, ini);
  };
  if (E.aulaSel && aulas.some((a) => a.id === E.aulaSel)) painelAula(E.aulaSel);
}

function novaAula(servicos, ini) {
  const padrao = E.semana === 0 ? hoje0() : ini;
  modal("Nova aula", [
    { id: "servico", rot: "Aula ou serviço", tipo: "select", opcoes: servicos.map((s) => [s.id, s.nome]), req: true },
    { id: "data", rot: "Data", tipo: "date", valor: isoData(padrao), req: true },
    { id: "hora", rot: "Horário", tipo: "time", valor: "08:00", req: true },
    { id: "nivel", rot: "Nível", tipo: "select", opcoes: NIVEIS },
    { id: "instrutora", rot: "Instrutora / fisioterapeuta", max_len: 80 },
    { id: "semanas", rot: "Repetir toda semana por quantas semanas?", tipo: "number", valor: 1, min: 1, max: 16, req: true },
  ], async (v) => {
    const s = servicos.find((x) => x.id === v.servico);
    const base = new Date(`${v.data}T${v.hora}:00`);
    const n = Math.min(16, Math.max(1, parseInt(v.semanas, 10) || 1));
    const linhas = Array.from({ length: n }, (_, i) => ({
      estudio_id: EID(), servico_id: s.id, inicio: addDias(base, 7 * i).toISOString(),
      nivel: nulo(v.nivel), instrutora: nulo(v.instrutora), capacidade: s.capacidade,
    }));
    await q(sb.from("aulas").insert(linhas));
    aviso(n > 1 ? `${n} aulas criadas` : "Aula criada");
  }, "Criar");
}

async function painelAula(id) {
  const P = $("#painel-aula"); if (!P) return;
  P.innerHTML = `<div class="bloco"><p class="vazio">Carregando aula…</p></div>`;
  let a, alunas;
  try {
    [a, alunas] = await Promise.all([
      q(sb.from("aulas").select("id,inicio,nivel,instrutora,capacidade,cancelada,servicos(nome,tipo,aparelho),reservas(id,aparelho_num,status,alunas(id,nome))").eq("id", id).single()),
      q(sb.from("alunas").select("id,nome").eq("estudio_id", EID()).eq("ativa", true).order("nome")),
    ]);
  } catch (e) { P.innerHTML = `<div class="bloco"><p class="erro">${esc(msgErro(e))}</p></div>`; return; }
  const rot = a.servicos?.aparelho || (a.servicos?.tipo === "turma" ? "Lugar" : "Sala");
  const por = Object.fromEntries(a.reservas.map((r) => [r.aparelho_num, r]));
  const ja = new Set(a.reservas.map((r) => r.alunas?.id));
  const opts = alunas.filter((x) => !ja.has(x.id)).map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`).join("");
  const ST = { agendada: "Agendada", presente: "Presente", falta: "Faltou", falta_avisada: "Avisou (reposição)" };

  P.innerHTML = `<div class="bloco">
    <div class="cab"><div><p class="rot">${DIAS[new Date(a.inicio).getDay()]} ${ddmm(a.inicio)} · ${hhmm(a.inicio)}</p>
      <h2>${esc(a.servicos?.nome)}${a.nivel ? " · " + esc(a.nivel) : ""}</h2>
      <p class="sub">${a.instrutora ? "Com " + esc(a.instrutora) + " · " : ""}${a.reservas.length} de ${a.capacidade} ocupados${a.cancelada ? " · <b>aula cancelada</b>" : ""}</p></div>
      <div class="acoes-topo"><button class="btn sec peq" data-p="cancelar">${a.cancelada ? "Reabrir aula" : "Cancelar aula"}</button><button class="btn sec peq" data-p="apagar">Apagar aula</button></div></div>
    <div class="aparelhos">${Array.from({ length: a.capacidade }, (_, i) => {
      const n = i + 1, r = por[n];
      if (r) return `<div class="ap oc ${r.status === "presente" ? "presente" : r.status === "falta" ? "falta" : ""}"><small>${esc(rot)} ${n}</small>
        <b>${esc(r.alunas?.nome)}</b><span class="mut">${esc(ST[r.status] || r.status)}</span>
        <div class="acoes"><button data-r="${esc(r.id)}" data-s="presente">Presente</button><button data-r="${esc(r.id)}" data-s="falta">Faltou</button><button data-r="${esc(r.id)}" data-s="falta_avisada">Avisou</button><button data-r="${esc(r.id)}" data-s="tirar">Tirar</button></div></div>`;
      return `<div class="ap"><small>${esc(rot)} ${n} · livre</small>${opts ? `<select data-n="${n}" aria-label="Aluna para ${esc(rot)} ${n}"><option value="">Escolher aluna…</option>${opts}</select>` : `<span class="mut">Cadastre alunas primeiro</span>`}</div>`;
    }).join("")}</div>
    <p class="sub m0">"Faltou" desconta do plano. "Avisou" não desconta e vira reposição.</p>
  </div>`;

  P.onchange = async (ev) => {
    const s = ev.target.closest("select[data-n]"); if (!s || !s.value) return;
    try { await q(sb.from("reservas").insert({ estudio_id: EID(), aula_id: a.id, aluna_id: s.value, aparelho_num: +s.dataset.n })); aviso("Aluna agendada"); painelAula(id); atualizarSemana(); }
    catch (e) { falha(e); painelAula(id); }
  };
  P.onclick = async (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.r) {
        if (b.dataset.s === "tirar") await q(sb.from("reservas").delete().eq("id", b.dataset.r));
        else await q(sb.from("reservas").update({ status: b.dataset.s }).eq("id", b.dataset.r));
        painelAula(id); atualizarSemana();
      } else if (b.dataset.p === "cancelar") {
        await q(sb.from("aulas").update({ cancelada: !a.cancelada }).eq("id", a.id)); render();
      } else if (b.dataset.p === "apagar") {
        if (b.dataset.conf !== "1") { b.dataset.conf = "1"; b.textContent = "Confirmar: apagar"; return; }
        await q(sb.from("aulas").delete().eq("id", a.id)); E.aulaSel = null; aviso("Aula apagada"); render();
      }
    } catch (e) { falha(e); }
  };
}
async function atualizarSemana() {
  // atualiza só os contadores da grade sem recarregar o painel
  const ini = inicioSemana(E.semana), fim = addDias(ini, 7);
  try {
    const aulas = await q(sb.from("aulas").select("id,capacidade,reservas(id)").eq("estudio_id", EID()).gte("inicio", ini.toISOString()).lt("inicio", fim.toISOString()));
    aulas.forEach((a) => { const b = document.querySelector(`.aula[data-aula="${CSS.escape(a.id)}"] .oc`); if (b && !b.textContent.includes("cancelada")) b.textContent = a.reservas.length + "/" + a.capacidade; });
  } catch (e) {}
}

/* ================= AVALIAÇÕES (FUNIL) ================= */
async function vAvaliacoes(C) {
  const desde = addDias(hoje0(), -90).toISOString();
  const leads = await q(sb.from("leads").select("*").eq("estudio_id", EID()).gte("criado_em", desde).order("horario", { ascending: true, nullsFirst: false }));
  const n = (e) => leads.filter((l) => l.etapa === e).length;
  const vieram = n("veio") + n("fechou") + n("nao_fechou");
  C.innerHTML = `
  <div class="cab"><div><p class="rot">Avaliações · últimos 90 dias</p><h1>Do pedido de horário ao plano fechado</h1>
    <p class="sub">${leads.length} pediram horário · ${vieram} vieram · ${n("fechou")} fecharam${vieram ? ` (${Math.round((n("fechou") / vieram) * 100)}% de quem veio)` : ""}.</p></div>
    <button class="btn azul peq" data-a="novo">Nova avaliação</button></div>
  <div class="kanban">${ETAPAS.map(([e, rot]) => `<div class="col"><h3>${esc(rot)}<span>${n(e)}</span></h3>${leads.filter((l) => l.etapa === e).map((l) => `
    <div class="card"><b>${esc(l.nome)}</b>
      <small>${l.horario ? DIAS[new Date(l.horario).getDay()] + " " + ddmm(l.horario) + " · " + hhmm(l.horario) : "Sem horário"}${l.servico ? " · " + esc(l.servico) : ""}</small>
      <small>${esc(l.anuncio ? "Anúncio: " + l.anuncio : l.origem || "")}${l.telefone ? " · " + esc(l.telefone) : ""}</small>
      ${l.motivo ? `<small>Motivo: ${esc(l.motivo)}</small>` : ""}
      <select data-lead="${esc(l.id)}" aria-label="Etapa de ${esc(l.nome)}">${ETAPAS.map(([v, r]) => `<option value="${v}"${v === l.etapa ? " selected" : ""}>${esc(r)}</option>`).join("")}</select>
      ${l.etapa === "fechou" && !l.aluna_id ? `<button class="btn peq" data-virar="${esc(l.id)}">Cadastrar como aluna</button>` : ""}
      ${l.aluna_id ? `<a href="#aluna/${esc(l.aluna_id)}">Ver aluna</a>` : ""}
    </div>`).join("") || `<span class="mut">—</span>`}</div>`).join("")}</div>`;

  C.onchange = async (ev) => {
    const s = ev.target.closest("select[data-lead]"); if (!s) return;
    if (s.value === "nao_fechou") {
      modal("Por que não fechou?", [{ id: "motivo", rot: "Motivo", tipo: "select", opcoes: ["Achou caro", "Faltou na avaliação", "Vai pensar", "Horário não serve", "Outro"] }],
        async (v) => { await q(sb.from("leads").update({ etapa: "nao_fechou", motivo: v.motivo }).eq("id", s.dataset.lead)); });
      return;
    }
    try { await q(sb.from("leads").update({ etapa: s.value }).eq("id", s.dataset.lead)); render(); } catch (e) { falha(e); }
  };
  C.onclick = async (ev) => {
    const b = ev.target.closest("[data-a],[data-virar]"); if (!b) return;
    if (b.dataset.a === "novo") return novoLead();
    const l = leads.find((x) => x.id === b.dataset.virar);
    try {
      const a = await q(sb.from("alunas").insert({ estudio_id: EID(), nome: l.nome, telefone: l.telefone, origem: l.origem, anuncio: l.anuncio }).select("id").single());
      await q(sb.from("leads").update({ aluna_id: a.id }).eq("id", l.id));
      location.hash = "aluna/" + a.id;
    } catch (e) { falha(e); }
  };
}
function novoLead() {
  modal("Nova avaliação", [
    { id: "nome", rot: "Nome", req: true, max_len: 120 },
    { id: "telefone", rot: "WhatsApp", tipo: "tel", max_len: 30 },
    { id: "servico", rot: "Interesse", tipo: "select", opcoes: ["Pilates", "Fisioterapia", "LPF / hipopressivos", "Terapia manual", "Pilates gestante"] },
    { id: "data", rot: "Data da avaliação", tipo: "date", valor: isoData(hoje0()) },
    { id: "hora", rot: "Horário", tipo: "time", valor: "09:00" },
    { id: "origem", rot: "De onde veio", tipo: "select", opcoes: ORIGENS },
    { id: "anuncio", rot: "Qual anúncio (se veio de anúncio)", max_len: 80 },
  ], async (v) => {
    await q(sb.from("leads").insert({
      estudio_id: EID(), nome: v.nome, telefone: nulo(v.telefone), servico: v.servico,
      horario: v.data && v.hora ? new Date(`${v.data}T${v.hora}:00`).toISOString() : null,
      origem: v.origem, anuncio: nulo(v.anuncio),
    }));
    aviso("Avaliação registrada");
  });
}

/* ================= ALUNAS ================= */
async function vAlunas(C) {
  const [alunas, saldos] = await Promise.all([
    q(sb.from("alunas").select("id,nome,telefone,origem,ativa").eq("estudio_id", EID()).order("nome")),
    q(sb.from("planos_saldo").select("aluna_id,nome,aulas_total,usadas,vencimento").eq("estudio_id", EID()).eq("ativo", true)),
  ]);
  const planos = {};
  saldos.forEach((p) => (planos[p.aluna_id] = planos[p.aluna_id] || []).push(p));
  const ativas = alunas.filter((a) => a.ativa).length;
  C.innerHTML = `
  <div class="cab"><div><p class="rot">Alunas e pacientes</p><h1>${ativas} ${ativas === 1 ? "ativa" : "ativas"}</h1></div>
    <div class="acoes-topo"><input id="busca" type="search" placeholder="Buscar pelo nome" aria-label="Buscar aluna">
    <button class="btn azul peq" data-a="nova">Nova aluna</button></div></div>
  <div class="bloco"><div class="tab"><table><thead><tr><th>Nome</th><th>Plano</th><th>Restam</th><th>Vence</th><th>Origem</th><th>Situação</th></tr></thead>
  <tbody id="tb">${alunas.map((a) => {
    const p = (planos[a.id] || [])[0];
    const r = p ? Math.max(0, p.aulas_total - p.usadas) : null;
    return `<tr class="cl" data-id="${esc(a.id)}" data-nome="${esc(a.nome.toLowerCase())}"><td><b>${esc(a.nome)}</b></td><td>${p ? esc(p.nome) + ((planos[a.id] || []).length > 1 ? " +" + ((planos[a.id].length) - 1) : "") : '<span class="mut">sem plano</span>'}</td>
      <td>${r == null ? "—" : r <= 2 ? `<span class="pill al">${r}</span>` : r}</td><td>${p ? dataBR(p.vencimento) : "—"}</td><td>${esc(a.origem || "—")}</td>
      <td>${a.ativa ? '<span class="pill ok">ativa</span>' : '<span class="pill">inativa</span>'}</td></tr>`;
  }).join("") || `<tr><td colspan="6" class="vazio">Nenhuma aluna cadastrada ainda.</td></tr>`}</tbody></table></div></div>`;
  C.oninput = (ev) => {
    if (ev.target.id !== "busca") return;
    const t = ev.target.value.toLowerCase().trim();
    C.querySelectorAll("#tb tr[data-id]").forEach((tr) => (tr.hidden = t && !tr.dataset.nome.includes(t)));
  };
  C.onclick = (ev) => {
    if (ev.target.closest('[data-a="nova"]')) return novaAluna();
    const tr = ev.target.closest("tr[data-id]"); if (tr) location.hash = "aluna/" + tr.dataset.id;
  };
}
function camposAluna(a = {}) {
  return [
    { id: "nome", rot: "Nome completo", req: true, valor: a.nome, max_len: 120 },
    { id: "telefone", rot: "WhatsApp", tipo: "tel", valor: a.telefone, max_len: 30 },
    { id: "email", rot: "E-mail", tipo: "email", valor: a.email, max_len: 120 },
    { id: "nascimento", rot: "Nascimento", tipo: "date", valor: a.nascimento },
    { id: "origem", rot: "De onde veio", tipo: "select", opcoes: ORIGENS, valor: a.origem },
    { id: "anuncio", rot: "Qual anúncio", valor: a.anuncio, max_len: 80 },
  ];
}
const linhaAluna = (v) => ({ nome: v.nome, telefone: nulo(v.telefone), email: nulo(v.email), nascimento: nulo(v.nascimento), origem: nulo(v.origem), anuncio: nulo(v.anuncio) });
function novaAluna() {
  modal("Nova aluna ou paciente", camposAluna(), async (v) => {
    const a = await q(sb.from("alunas").insert({ estudio_id: EID(), ...linhaAluna(v) }).select("id").single());
    aviso("Aluna cadastrada"); location.hash = "aluna/" + a.id;
  });
}

/* ================= FICHA DA ALUNA ================= */
async function vAluna(C, id) {
  if (!id) { location.hash = "alunas"; return; }
  const agoraISO = new Date().toISOString();
  const [a, planos, reservas, saude] = await Promise.all([
    q(sb.from("alunas").select("*").eq("id", id).eq("estudio_id", EID()).maybeSingle()),
    q(sb.from("planos_saldo").select("*").eq("aluna_id", id).order("criado_em", { ascending: false })),
    q(sb.from("reservas").select("id,status,aparelho_num,aulas!inner(inicio,servicos(nome,aparelho))").eq("aluna_id", id)),
    q(sb.rpc("pode_ver_saude", { e: EID() })),
  ]);
  if (!a) { C.innerHTML = `<div class="bloco"><h2>Aluna não encontrada neste estúdio</h2><a href="#alunas">Voltar</a></div>`; return; }
  let ficha = null, evol = [];
  if (saude) {
    [ficha, evol] = await Promise.all([
      q(sb.from("fichas").select("*").eq("aluna_id", id).maybeSingle()),
      q(sb.from("evolucoes").select("*").eq("aluna_id", id).order("data")),
    ]);
  }
  const prox = reservas.filter((r) => r.aulas.inicio >= agoraISO).sort((x, y) => x.aulas.inicio.localeCompare(y.aulas.inicio));
  const hist = reservas.filter((r) => r.aulas.inicio < agoraISO).sort((x, y) => y.aulas.inicio.localeCompare(x.aulas.inicio)).slice(0, 10);
  const ST = { agendada: "Agendada", presente: "Presente", falta: "Faltou", falta_avisada: "Avisou" };
  const presentes = hist.filter((r) => r.status === "presente").length;

  C.innerHTML = `
  <div class="cab"><div><p class="rot"><a href="#alunas">Alunas e pacientes</a></p><h1>${esc(a.nome)}</h1>
    <p class="sub">${[a.telefone, a.email, a.origem && "Veio por " + a.origem + (a.anuncio ? " (" + a.anuncio + ")" : "")].filter(Boolean).map(esc).join(" · ") || "Sem contato cadastrado"}</p></div>
    <div class="acoes-topo"><button class="btn sec peq" data-a="editar">Editar dados</button><button class="btn sec peq" data-a="ativa">${a.ativa ? "Marcar como inativa" : "Reativar"}</button></div></div>
  <div class="cols">
    <div class="bloco"><div class="cab"><h2>Planos e pacotes</h2><button class="btn azul peq" data-a="plano">Novo plano</button></div>
      <div class="linhas">${planos.length ? planos.map((p) => {
        const r = Math.max(0, p.aulas_total - p.usadas), d = diasAte(p.vencimento);
        return `<div><span><b>${esc(p.nome)}</b><small>${esc(nomeDe(CATEG, p.categoria))} · ${p.usadas} de ${p.aulas_total} usadas · ${dataBR(p.inicio)} a ${dataBR(p.vencimento)}${p.valor ? " · R$ " + Number(p.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : ""}</small></span>
          <span class="acoes-topo">${!p.ativo ? '<span class="pill">encerrado</span>' : r <= 2 || d <= 5 ? `<span class="pill al">restam ${r}</span>` : `<span class="pill ok">restam ${r}</span>`}
          ${p.ativo ? `<button class="link" data-encerrar="${esc(p.id)}">Encerrar</button>` : ""}</span></div>`;
      }).join("") : `<p class="vazio">Sem plano. Crie o primeiro plano ou pacote.</p>`}</div>
      <h2>Próximas aulas</h2>
      <div class="linhas">${prox.length ? prox.map((r) => `<div><span>${DIAS[new Date(r.aulas.inicio).getDay()]} ${ddmm(r.aulas.inicio)} · ${hhmm(r.aulas.inicio)}<small>${esc(r.aulas.servicos?.nome)} · ${esc(r.aulas.servicos?.aparelho || "Lugar")} ${r.aparelho_num}</small></span><span class="pill">${esc(ST[r.status])}</span></div>`).join("") : `<p class="vazio">Nenhuma aula marcada. Marque pela agenda.</p>`}</div>
      <h2>Últimas aulas</h2>
      <div class="linhas">${hist.length ? hist.map((r) => `<div><span>${ddmm(r.aulas.inicio)} · ${hhmm(r.aulas.inicio)}<small>${esc(r.aulas.servicos?.nome)}</small></span><span class="pill ${r.status === "presente" ? "ok" : r.status === "falta" ? "ruim" : ""}">${esc(ST[r.status])}</span></div>`).join("") : `<p class="vazio">Ainda sem histórico.</p>`}</div>
      ${hist.length ? `<p class="sub m0">Frequência nas últimas ${hist.length}: ${Math.round((presentes / hist.length) * 100)}%.</p>` : ""}
    </div>
    <div class="bloco"><div class="cab"><h2>Ficha de saúde e evolução</h2>${saude ? '<button class="btn azul peq" data-a="evol">Nova evolução</button>' : ""}</div>
      ${!saude ? `<p class="trava">A ficha de saúde é visível só para a dona do estúdio e a fisioterapeuta. Ela protege dados sensíveis da paciente (LGPD).</p>` : `
      <p class="sub m0">${a.consentimento_em ? "Aviso de privacidade aceito em " + new Date(a.consentimento_em).toLocaleDateString("pt-BR") + "." : `Sem consentimento registrado. <button class="link" data-a="consent">Registrar que a paciente aceitou</button>`}</p>
      <form id="form-ficha" class="grade2 uma">
        <label>Queixa principal<textarea id="f-queixa" maxlength="2000">${esc(ficha?.queixa)}</textarea></label>
        <label>Objetivo<textarea id="f-objetivo" maxlength="2000">${esc(ficha?.objetivo)}</textarea></label>
        <label>Restrições e cuidados<textarea id="f-restricoes" maxlength="2000">${esc(ficha?.restricoes)}</textarea></label>
        <div><button class="btn peq" type="submit">Salvar ficha</button> <span class="mut">${ficha ? "Atualizada em " + new Date(ficha.atualizado_em).toLocaleDateString("pt-BR") : ""}</span></div>
      </form>
      ${grafDor(evol)}
      <div class="linhas">${evol.length ? evol.slice().reverse().map((x) => `<div><span><b>${dataBR(x.data)}</b>${x.dor != null ? " · dor " + x.dor + "/10" : ""}${x.flexao_cm != null ? " · flexão " + x.flexao_cm + " cm" : ""}<small>${esc(x.nota || "")}</small></span></div>`).join("") : `<p class="vazio">Nenhuma evolução registrada.</p>`}</div>`}
    </div>
  </div>`;

  C.onclick = async (ev) => {
    const b = ev.target.closest("[data-a],[data-encerrar]"); if (!b) return;
    try {
      if (b.dataset.encerrar) { await q(sb.from("planos").update({ ativo: false }).eq("id", b.dataset.encerrar)); return render(); }
      const ac = b.dataset.a;
      if (ac === "editar") modal("Editar dados", camposAluna(a), async (v) => { await q(sb.from("alunas").update(linhaAluna(v)).eq("id", id)); aviso("Dados salvos"); });
      if (ac === "ativa") { await q(sb.from("alunas").update({ ativa: !a.ativa }).eq("id", id)); render(); }
      if (ac === "consent") { await q(sb.from("alunas").update({ consentimento_em: new Date().toISOString() }).eq("id", id)); render(); }
      if (ac === "plano") novoPlano(id);
      if (ac === "evol") modal("Nova evolução", [
        { id: "data", rot: "Data", tipo: "date", valor: isoData(hoje0()), req: true },
        { id: "dor", rot: "Dor de 0 a 10", tipo: "number", min: 0, max: 10 },
        { id: "flexao", rot: "Flexão anterior (cm)", tipo: "number", passo: "0.5" },
        { id: "nota", rot: "Anotação", tipo: "textarea", max_len: 2000 },
      ], async (v) => {
        await q(sb.from("evolucoes").insert({ estudio_id: EID(), aluna_id: id, data: v.data, dor: v.dor === "" ? null : +v.dor, flexao_cm: v.flexao === "" ? null : +v.flexao, nota: nulo(v.nota) }));
        aviso("Evolução registrada");
      });
    } catch (e) { falha(e); }
  };
  const ff = $("#form-ficha");
  if (ff) ff.onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      await q(sb.from("fichas").upsert({ aluna_id: id, estudio_id: EID(), queixa: nulo($("#f-queixa").value.trim()), objetivo: nulo($("#f-objetivo").value.trim()), restricoes: nulo($("#f-restricoes").value.trim()), atualizado_em: new Date().toISOString() }));
      aviso("Ficha salva");
    } catch (e) { falha(e); }
  };
}
function novoPlano(alunaId) {
  const ini = hoje0();
  modal("Novo plano ou pacote", [
    { id: "nome", rot: "Nome do plano", req: true, valor: "Pilates 2x por semana", max_len: 80 },
    { id: "categoria", rot: "Tipo", tipo: "select", opcoes: CATEG },
    { id: "total", rot: "Quantidade de aulas ou sessões", tipo: "number", valor: 8, min: 1, max: 400, req: true },
    { id: "inicio", rot: "Início", tipo: "date", valor: isoData(ini), req: true },
    { id: "venc", rot: "Vencimento", tipo: "date", valor: isoData(addDias(ini, 30)), req: true },
    { id: "valor", rot: "Valor (R$)", tipo: "number", passo: "0.01", min: 0 },
  ], async (v) => {
    await q(sb.from("planos").insert({ estudio_id: EID(), aluna_id: alunaId, nome: v.nome, categoria: v.categoria, aulas_total: +v.total, inicio: v.inicio, vencimento: v.venc, valor: v.valor === "" ? null : +v.valor }));
    aviso("Plano criado");
  }, "Criar plano");
}
function grafDor(evol) {
  const pts = evol.filter((x) => x.dor != null);
  if (pts.length < 2) return "";
  const W = 420, H = 170, L = 26, R = 410, T = 12, B = 140;
  const xs = (i) => L + (i * (R - L)) / (pts.length - 1), ys = (v) => B - (v / 10) * (B - T);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${xs(i).toFixed(1)} ${ys(p.dor).toFixed(1)}`).join(" ");
  return `<div><p class="rot">Dor ao longo do tempo</p><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Dor foi de ${pts[0].dor} para ${pts[pts.length - 1].dor}">
    ${[0, 5, 10].map((v) => `<line x1="${L}" x2="${R}" y1="${ys(v)}" y2="${ys(v)}" stroke="#E3D6CA"/><text x="4" y="${ys(v) + 4}">${v}</text>`).join("")}
    <path d="${d} L${R} ${B} L${L} ${B} Z" fill="#E2E8EA"/><path d="${d}" fill="none" stroke="#5C7585" stroke-width="2"/>
    ${pts.map((p, i) => `<circle cx="${xs(i)}" cy="${ys(p.dor)}" r="${i === pts.length - 1 ? 5 : 3}" fill="${i === pts.length - 1 ? "#5C7585" : "#FBF6F1"}" stroke="#5C7585" stroke-width="1.5"/>`).join("")}
    <text x="${L}" y="${H - 6}">${dataBR(pts[0].data)}</text><text x="${R - 60}" y="${H - 6}">${dataBR(pts[pts.length - 1].data)}</text></svg></div>`;
}

/* ================= SERVIÇOS ================= */
const PADRAO = [
  { nome: "Pilates Reformer", categoria: "pilates", tipo: "turma", aparelho: "Reformer", capacidade: 6, duracao_min: 50 },
  { nome: "Pilates Solo", categoria: "pilates", tipo: "turma", aparelho: "Mat / solo", capacidade: 8, duracao_min: 50 },
  { nome: "Avaliação experimental", categoria: "pilates", tipo: "avaliacao", aparelho: "Sala", capacidade: 1, duracao_min: 50 },
  { nome: "Fisioterapia", categoria: "fisioterapia", tipo: "individual", aparelho: "Sala", capacidade: 1, duracao_min: 50 },
  { nome: "LPF / hipopressivos", categoria: "lpf", tipo: "individual", aparelho: "Sala", capacidade: 1, duracao_min: 40 },
  { nome: "Terapia manual", categoria: "terapia_manual", tipo: "individual", aparelho: "Sala", capacidade: 1, duracao_min: 50 },
];
async function vServicos(C) {
  const lista = await q(sb.from("servicos").select("*").eq("estudio_id", EID()).order("nome"));
  C.innerHTML = `
  <div class="cab"><div><p class="rot">Aulas e serviços</p><h1>O que o estúdio oferece</h1>
    <p class="sub">Turmas usam aparelhos (ex.: 6 reformers). Sessões individuais de fisioterapia, LPF e terapia manual usam 1 lugar.</p></div>
    <div class="acoes-topo">${lista.length ? "" : '<button class="btn sec peq" data-a="padrao">Criar os serviços mais comuns</button>'}<button class="btn azul peq" data-a="novo">Novo serviço</button></div></div>
  <div class="bloco"><div class="tab"><table><thead><tr><th>Nome</th><th>Tipo</th><th>Categoria</th><th>Aparelho</th><th>Vagas</th><th>Duração</th><th></th></tr></thead><tbody>
  ${lista.map((s) => `<tr><td><b>${esc(s.nome)}</b></td><td>${esc(nomeDe(TIPOS, s.tipo))}</td><td>${esc(nomeDe(CATEG, s.categoria))}</td><td>${esc(s.aparelho || "—")}</td><td>${s.capacidade}</td><td>${s.duracao_min} min</td>
    <td><button class="link" data-ativo="${esc(s.id)}" data-v="${s.ativo ? "0" : "1"}">${s.ativo ? "Desativar" : "Ativar"}</button></td></tr>`).join("") || `<tr><td colspan="7" class="vazio">Nenhum serviço ainda. Use "Criar os serviços mais comuns" para começar rápido.</td></tr>`}
  </tbody></table></div></div>`;
  C.onclick = async (ev) => {
    const b = ev.target.closest("[data-a],[data-ativo]"); if (!b) return;
    try {
      if (b.dataset.ativo) { await q(sb.from("servicos").update({ ativo: b.dataset.v === "1" }).eq("id", b.dataset.ativo)); return render(); }
      if (b.dataset.a === "padrao") { await q(sb.from("servicos").insert(PADRAO.map((s) => ({ ...s, estudio_id: EID() })))); aviso("Serviços criados"); return render(); }
      if (b.dataset.a === "novo") modal("Novo serviço", [
        { id: "nome", rot: "Nome", req: true, max_len: 80 },
        { id: "tipo", rot: "Tipo", tipo: "select", opcoes: TIPOS },
        { id: "categoria", rot: "Categoria", tipo: "select", opcoes: CATEG },
        { id: "aparelho", rot: "Aparelho ou espaço", tipo: "select", opcoes: APARELHOS },
        { id: "capacidade", rot: "Vagas por aula (aparelhos)", tipo: "number", valor: 1, min: 1, max: 30, req: true },
        { id: "duracao", rot: "Duração (minutos)", tipo: "number", valor: 50, min: 10, max: 240, req: true },
      ], async (v) => {
        await q(sb.from("servicos").insert({ estudio_id: EID(), nome: v.nome, tipo: v.tipo, categoria: v.categoria, aparelho: v.aparelho, capacidade: +v.capacidade, duracao_min: +v.duracao }));
        aviso("Serviço criado");
      });
    } catch (e) { falha(e); }
  };
}

/* ================= ADMINISTRADOR ================= */
async function vAdmin(C) {
  const ests = await q(sb.from("estudios").select("id,nome,cidade,criado_em").order("nome"));
  E.estudios = ests.map((x) => ({ id: x.id, nome: x.nome, cidade: x.cidade }));
  if (!E.estudio && E.estudios.length) E.estudio = E.estudios[0];
  topo();
  const equipes = await Promise.all(ests.map((x) => q(sb.rpc("listar_membros", { e: x.id })).catch(() => [])));
  C.innerHTML = `
  <div class="cab"><div><p class="rot">Administrador</p><h1>Estúdios e equipe</h1>
    <p class="sub">Só você vê esta tela. Você acompanha agenda, alunas e funil de cada estúdio, mas não vê a ficha de saúde das pacientes.</p></div>
    <button class="btn azul peq" data-a="novo">Novo estúdio</button></div>
  ${ests.length ? ests.map((x, i) => `<div class="bloco">
    <div class="cab"><div><h2>${esc(x.nome)}</h2><p class="sub">${esc(x.cidade || "Cidade não informada")} · desde ${new Date(x.criado_em).toLocaleDateString("pt-BR")}</p></div>
      <div class="acoes-topo"><button class="btn sec peq" data-abrir="${esc(x.id)}">Abrir estúdio</button><button class="btn sec peq" data-membro="${esc(x.id)}">Adicionar pessoa</button><button class="btn sec peq" data-editar="${esc(x.id)}">Editar</button></div></div>
    <div class="linhas">${equipes[i].length ? equipes[i].map((m) => `<div><span>${esc(m.email)}<small>${esc(nomeDe(PAPEIS, m.papel))}</small></span><button class="link" data-tirar="${esc(m.user_id)}" data-est="${esc(x.id)}">Remover</button></div>`).join("") : `<p class="vazio">Ninguém da equipe ainda.</p>`}</div>
  </div>`).join("") : `<div class="bloco"><p class="vazio">Nenhum estúdio. Clique em "Novo estúdio" para cadastrar o primeiro cliente.</p></div>`}
  <div class="bloco"><h2>Como dar acesso a alguém do estúdio</h2>
    <p class="sub m0">1. No Supabase, vá em Authentication → Users → Add user e crie o login com o e-mail da pessoa e uma senha forte (mínimo 8 caracteres).<br>2. Aqui, clique em "Adicionar pessoa" no estúdio certo, coloque o mesmo e-mail e escolha o papel.<br>3. Envie o link do sistema e a senha para a pessoa pelo WhatsApp e peça para ela trocar a senha depois.</p></div>`;

  C.onclick = async (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.a === "novo") modal("Novo estúdio", [
        { id: "nome", rot: "Nome do estúdio", req: true, max_len: 120 },
        { id: "cidade", rot: "Cidade", max_len: 80 },
      ], async (v) => { await q(sb.from("estudios").insert({ nome: v.nome, cidade: nulo(v.cidade) })); aviso("Estúdio criado"); });
      if (b.dataset.editar) {
        const x = ests.find((y) => y.id === b.dataset.editar);
        modal("Editar estúdio", [{ id: "nome", rot: "Nome", req: true, valor: x.nome }, { id: "cidade", rot: "Cidade", valor: x.cidade }],
          async (v) => { await q(sb.from("estudios").update({ nome: v.nome, cidade: nulo(v.cidade) }).eq("id", x.id)); });
      }
      if (b.dataset.abrir) {
        E.estudio = E.estudios.find((y) => y.id === b.dataset.abrir);
        try { localStorage.setItem("mola-estudio", EID()); } catch (e) {}
        topo(); location.hash = "hoje";
      }
      if (b.dataset.membro) modal("Adicionar pessoa ao estúdio", [
        { id: "email", rot: "E-mail do login", tipo: "email", req: true },
        { id: "papel", rot: "Papel", tipo: "select", opcoes: PAPEIS },
      ], async (v) => {
        const r = await q(sb.rpc("adicionar_membro", { e: b.dataset.membro, email_membro: v.email, papel_membro: v.papel }));
        if (r === "nao_encontrado") throw new Error("Esse e-mail ainda não tem login. Crie primeiro no Supabase (Authentication → Add user).");
        aviso("Pessoa adicionada");
      }, "Adicionar", "A dona do estúdio e a fisioterapeuta veem a ficha de saúde. A recepção vê agenda, alunas e planos.");
      if (b.dataset.tirar) {
        if (b.dataset.conf !== "1") { b.dataset.conf = "1"; b.textContent = "Confirmar remoção"; return; }
        await q(sb.from("membros").delete().eq("estudio_id", b.dataset.est).eq("user_id", b.dataset.tirar)); aviso("Removida"); render();
      }
    } catch (e) { falha(e); }
  };
}

iniciar();
