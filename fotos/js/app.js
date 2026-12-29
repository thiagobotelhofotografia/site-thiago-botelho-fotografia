// FotoPix — app do fotógrafo (e página de escolha do cliente com ?g=ID_DA_GALERIA)
import { db, storage, fn, auth, entrar, sair, aoMudarLogin, esc, configurado, avisoConfig } from "./firebase.js";
import { collection, doc, setDoc, getDoc, getDocs, deleteDoc, query, where, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { LOJA } from "./config.js";
import { fazerAmostra } from "./watermark.js";
import { assinaturas, arquivoParaImagem } from "./face.js";
import { proteger } from "./protect.js";

const $ = q => document.querySelector(q);
const app = $("#app"), paybar = $("#paybar"), nav = $("#nav");
const brl = c => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pad = n => String(n).padStart(2, "0");
const BASE = location.href.replace(/[^/]*([?#].*)?$/, "");          // .../fotos/
const galLink = id => `${BASE}app.html?g=${id}`;
const albunsLink = () => `${BASE}albuns.html`;
// Link que o fotógrafo compartilha: num álbum com senha, leva a chave de acesso (o cliente entra sem digitar)
const linkCompartilhar = (g, sg) => g.protegida && sg && sg.acesso ? `${galLink(g.id)}&a=${sg.acesso}` : galLink(g.id);
const novaChave = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const dataLonga = iso => iso ? new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }) : "";
let acaoVisor = null;   // botão extra no visor (o fotógrafo usa para escolher a capa)
const DEF_TIERS = [{ min: 3, pct: 10 }, { min: 5, pct: 15 }, { min: 10, pct: 20 }];

function toast(t) { const el = document.createElement("div"); el.className = "toast"; el.textContent = t; document.body.append(el); setTimeout(() => el.remove(), 2600); }
function qr(el, text) { el.innerHTML = ""; try { new QRCode(el, { text, width: 400, height: 400, correctLevel: QRCode.CorrectLevel.M }); } catch (e) { el.textContent = "QR Code indisponível"; } }
async function copiar(btn, text) {
  const l = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = "Copiado ✓"; } catch (e) { toast("Não deu para copiar aqui"); }
  setTimeout(() => btn.textContent = l, 1800);
}
function waLink(phone, text) {
  const d = String(phone || "").replace(/\D/g, "");
  if (d.length < 10) return `https://wa.me/?text=${encodeURIComponent(text)}`;
  return `https://wa.me/${d.length <= 11 ? "55" + d : d}?text=${encodeURIComponent(text)}`;
}
const fmtFone = v => { const d = String(v || "").replace(/\D/g, ""); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; };
const quando = ts => ts && ts.toDate ? ts.toDate().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "agora";

// ---------- Preço por quantidade (igual ao servidor) ----------
const tiersOf = g => (g.tiers || []).filter(t => t.min >= 2 && t.pct > 0 && t.pct < 100).sort((a, b) => a.min - b.min);
function preco(g, n) {
  const base = Math.round(Number(g.price) * 100); let pct = 0;
  for (const t of tiersOf(g)) if (n >= t.min) pct = t.pct;
  const unit = Math.round(base * (100 - pct) / 100);
  return { pct, unit, total: unit * n };
}
function tabela(g) {
  const ts = tiersOf(g), base = Math.round(g.price * 100);
  if (!ts.length) return `<div class="chips"><span>${brl(base)} por foto</span></div>`;
  const rows = [{ l: ts[0].min > 2 ? `1 a ${ts[0].min - 1} fotos` : "1 foto", u: base, p: 0 }, ...ts.map(t => ({ l: `${t.min}+ fotos`, u: Math.round(base * (100 - t.pct) / 100), p: t.pct }))];
  return `<div class="chips">${rows.map(r => `<span class="${r.p ? "d" : ""}">${r.l}: <strong>${brl(r.u)}</strong>/foto${r.p ? ` (−${r.p}%)` : ""}</span>`).join("")}</div>`;
}
function incentivo(g, n) {
  const t = tiersOf(g).find(t => n < t.min); if (!t || !n) return "";
  const u = Math.round(g.price * 100 * (100 - t.pct) / 100);
  return `<p class="sm" style="margin:8px 0;padding:8px 12px;border-radius:10px;background:var(--acc2)">Mais ${t.min - n} foto(s) e cada uma sai por <strong>${brl(u)}</strong> (−${t.pct}%)</p>`;
}

// ---------- Ajustes (ficam neste aparelho) ----------
const cfg = { insta: "", site: "https://www.thiagobotelhofotografia.com.br" };
try { Object.assign(cfg, JSON.parse(localStorage.getItem("fp_cfg") || "{}")); } catch (e) {}
const salvarCfg = () => { try { localStorage.setItem("fp_cfg", JSON.stringify(cfg)); } catch (e) {} };
const insta = () => cfg.insta.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/\/.*$/, "");
function assinatura() {
  const l = [], ig = insta();
  if (ig || cfg.site) l.push("");
  if (ig) l.push(`Instagram: @${ig}`);
  if (cfg.site) l.push(`Site: ${cfg.site}`);
  return l.join("\n");
}
// O cliente paga na nossa página de entrega (Pix na própria página ou cartão no Mercado Pago)
const linkPagar = o => o.entrega || o.pagar;
const textoCobranca = o => `Olá, ${o.nome}! Suas ${o.photoIds.length} foto(s) estão prontas 📸 Pague ${brl(Math.round(o.total * 100))} com Pix ou cartão e receba em alta resolução, sem marca d'água:\n${linkPagar(o)}${assinatura()}`;
const textoFotos = o => `Olá, ${o.nome}! Suas fotos estão aqui 📸\n${o.entrega}${assinatura()}`;
const textoGaleria = (g, sg) => { const ts = tiersOf(g); return `Suas fotos estão prontas 📸 Escolha as que quiser (${brl(Math.round(g.price * 100))} cada${ts.length ? `; a partir de ${ts[0].min} fotos tem ${ts[0].pct}% de desconto` : ""}) e pague com Pix ou cartão:\n${linkCompartilhar(g, sg)}${assinatura()}`; };

// ---------- Dados ----------
const S = { view: "gal", gid: null, gals: [], fotos: [], sel: new Set(), del: false, pedido: null, filtro: "all", busca: "", periodo: "30", parar: null, vendidas: new Set() };
async function carregarGalerias() {
  const s = await getDocs(collection(db, "galerias"));
  S.gals = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 9e9) - (a.createdAt?.seconds || 9e9));
}
async function carregarFotos(gid, publico, cred = {}) {
  // Cliente (sem login): as amostras vêm do servidor (que confere a senha, se o álbum tiver)
  if (publico) { S.fotos = (await fn("fotosDaGaleria")({ galeria: gid, ...cred })).data.fotos; return; }
  const s = await getDocs(query(collection(db, "photos"), where("galeria", "==", gid)));
  S.fotos = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.n || 0) - (b.n || 0));
}
async function carregarPedidos() {
  const s = await getDocs(query(collection(db, "orders"), where("tipo", "==", "rua")));
  return s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 9e9) - (a.createdAt?.seconds || 9e9));
}
const G = () => S.gals.find(g => g.id === S.gid);

// ---------- Copião ----------
function copiao(fotos, sel, opts = {}) {
  return `<div class="sheet ${opts.del ? "del" : ""}">
    <div class="sh-hd"><span>COPIÃO · ${fotos.length} foto(s)</span>${sel && fotos.length ? `<button class="all" id="all">${sel.size === fotos.length ? "Limpar seleção" : "Selecionar todas"}</button>` : ""}</div>
    <div class="cs">${fotos.map(p => { const on = sel && sel.has(p.id), sold = opts.vendidas && opts.vendidas.has(p.id); return `<div class="fw">
      <button class="fr ${on ? "sel" : ""} ${sold && opts.del ? "sold" : ""}" data-s="${esc(p.id)}" aria-pressed="${!!on}" aria-label="Foto ${p.n || ""}"><img src="${esc(p.previewUrl)}" alt="" draggable="false" loading="lazy"><span>${pad(p.n || 0)}<b>${on ? "✓" : ""}</b></span></button>
      <button class="zm" data-v="${esc(p.id)}" aria-label="Ver foto ${p.n || ""} maior">⤢</button></div>`; }).join("")}
      ${fotos.length ? "" : `<p class="sm" style="grid-column:1/-1;color:var(--muted);padding:20px;text-align:center">${opts.vazio || "Nenhuma foto ainda."}</p>`}</div></div>`;
}
function ligarCopiao(fotos, sel, redesenhar, podeSel = () => true) {
  app.querySelectorAll("[data-s]").forEach(b => b.onclick = () => {
    const id = b.dataset.s; if (!podeSel(id)) return toast("Essa foto já foi vendida e não pode ser apagada.");
    const y = scrollY; sel.has(id) ? sel.delete(id) : sel.add(id); redesenhar(); scrollTo(0, y);
  });
  app.querySelectorAll("[data-v]").forEach(b => b.onclick = () => visor(fotos, fotos.findIndex(p => p.id === b.dataset.v), sel, redesenhar, podeSel));
  const all = $("#all"); if (all) all.onclick = () => { const y = scrollY; if (sel.size === fotos.length) sel.clear(); else fotos.filter(p => podeSel(p.id)).forEach(p => sel.add(p.id)); redesenhar(); scrollTo(0, y); };
}
function visor(fotos, i, sel, redesenhar, podeSel) {
  const el = document.createElement("div"); el.id = "lb";
  const draw = () => {
    const p = fotos[i], on = sel.has(p.id);
    el.innerHTML = `<div class="bt"><span>${pad(p.n || i + 1)} / ${fotos.length}</span>${acaoVisor ? `<button data-c>${esc(acaoVisor.rotulo(p))}</button>` : ""}<button data-x>Fechar</button></div>
      <img src="${esc(p.previewUrl)}" alt="" draggable="false">
      <div class="bt"><button data-p ${i ? "" : "disabled"}>‹</button><button data-t class="${on ? "on" : ""}">${on ? "✓ Escolhida" : "Escolher"}</button><button data-n ${i < fotos.length - 1 ? "" : "disabled"}>›</button></div>`;
  };
  const fechar = () => { el.remove(); document.removeEventListener("keydown", key); redesenhar(); };
  const key = e => { if (e.key === "Escape") fechar(); if (e.key === "ArrowLeft" && i > 0) { i--; draw(); } if (e.key === "ArrowRight" && i < fotos.length - 1) { i++; draw(); } };
  el.onclick = e => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.hasAttribute("data-x")) return fechar();
    if (t.hasAttribute("data-c") && acaoVisor) { Promise.resolve(acaoVisor.fazer(fotos[i])).then(draw); return; }
    if (t.hasAttribute("data-p") && i > 0) i--;
    if (t.hasAttribute("data-n") && i < fotos.length - 1) i++;
    if (t.hasAttribute("data-t")) { const id = fotos[i].id; if (!podeSel(id)) return toast("Essa foto já foi vendida."); sel.has(id) ? sel.delete(id) : sel.add(id); }
    draw();
  };
  document.addEventListener("keydown", key); draw(); document.body.append(el);
}
function confirmarDigitando(titulo, texto, fazer, palavra = "EXCLUIR") {
  const el = document.createElement("div"); el.id = "cf";
  el.innerHTML = `<div class="card st" role="dialog" aria-modal="true"><h2 style="margin:0">${esc(titulo)}</h2><p class="mu" style="margin:0">${texto}</p>
    <div><label for="cfi">Para confirmar, digite <strong>${esc(palavra)}</strong></label><input id="cfi" autocomplete="off" autocapitalize="characters" placeholder="${esc(palavra)}"></div>
    <div class="row"><button class="b s" data-c="0">Cancelar</button><button class="b red" data-c="1" disabled>Apagar</button></div></div>`;
  document.body.append(el);
  const inp = el.querySelector("#cfi"), ok = el.querySelector('[data-c="1"]');
  inp.oninput = () => ok.disabled = inp.value.trim().toUpperCase() !== palavra;
  el.onclick = e => { const c = e.target.dataset && e.target.dataset.c; if (e.target === el || c === "0") el.remove(); if (c === "1" && !ok.disabled) { el.remove(); fazer(); } };
  inp.focus();
}

// ================== FOTÓGRAFO ==================
function ir(v) { S.view = v; acaoVisor = null; if (S.parar) { S.parar(); S.parar = null; } nav.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.n === v || (v === "galeria" && b.dataset.n === "gal") || (v === "cobranca" && b.dataset.n === "alb"))); paybar.hidden = true; render(); scrollTo(0, 0); }
nav.onclick = e => { const b = e.target.closest("[data-n]"); if (b) { S.gid = null; ir(b.dataset.n); } };
function render() { ({ gal: vGalerias, galeria: vGaleria, cobrar: vCobrar, cobranca: vCobranca, alb: vAlbuns, ven: vVendas, cfg: vAjustes })[S.view](); }

// --- Lista de galerias ---
async function vGalerias() {
  app.innerHTML = `<div class="spin"></div>`;
  await carregarGalerias();
  app.innerHTML = `<h1>Suas <em>galerias</em></h1><p class="mu">Uma galeria por lugar ou evento. Dentro dela você sobe as fotos, o cliente escolhe e você cobra.</p>
  <div class="card st" id="nova"><h2 style="margin:0">Nova galeria</h2>
    <div><label for="gt">Nome (lugar ou evento)</label><input id="gt" placeholder="Ex.: Praça da Liberdade 13/12"></div>
    <div><label for="gp">Preço por foto (R$)</label><input id="gp" type="number" inputmode="decimal" step="0.01" min="1" value="${LOJA.precoPadrao.toFixed(2)}"></div>
    <div><label>Desconto por quantidade</label>${DEF_TIERS.map((t, i) => `<div class="row" style="margin-bottom:6px"><input id="tm${i}" type="number" inputmode="numeric" min="2" value="${t.min}" aria-label="A partir de quantas fotos"><input id="tp${i}" type="number" inputmode="numeric" min="0" max="90" value="${t.pct}" aria-label="Desconto em porcentagem"></div>`).join("")}
      <p class="sm mu" style="margin:0">À esquerda: a partir de quantas fotos. À direita: % de desconto em cada foto. Ponha 0 para não usar.</p></div>
    <div><label for="gd">Data do evento</label><input id="gd" type="date" value="${hojeISO()}"></div>
    <label class="chk"><input type="checkbox" id="gl" checked> Mostrar na página de todos os álbuns</label>
    <label class="chk"><input type="checkbox" id="gs"> Proteger com senha</label>
    <div id="gsb" hidden><label for="gsv">Senha do álbum</label><input id="gsv" autocomplete="off" autocapitalize="off" placeholder="Ex.: praia2026">
      <p class="sm mu" style="margin:6px 0 0">Quem abrir pela página de álbuns precisa digitar a senha. O link que você compartilha pelo app já entra direto.</p></div>
    <button class="b" id="criar">Criar galeria</button><p class="err" id="gerr"></p></div>
  <div class="card st" style="margin-top:14px"><h2 style="margin:0">Página com todos os álbuns</h2>
    <p class="mu sm" style="margin:0">Para o cliente procurar o álbum dele: cada um aparece com capa, nome e data.</p>
    <div class="lk">${esc(albunsLink())}</div>
    <div class="row"><button class="b s" id="cpa">Copiar link</button><a class="b s" target="_blank" rel="noopener" href="${esc(waLink("", `Veja os álbuns de fotos e encontre as suas 📸\n${albunsLink()}${assinatura()}`))}">WhatsApp</a><a class="b s" target="_blank" rel="noopener" href="albuns.html">Abrir</a></div></div>
  <h2>Galerias (${S.gals.length})</h2>
  ${S.gals.length ? S.gals.map(g => `<button class="it" data-g="${esc(g.id)}"><div style="display:flex;justify-content:space-between;gap:10px"><strong>${g.protegida ? "🔒 " : ""}${esc(g.title)}</strong><span class="pill">${brl(Math.round(g.price * 100))}/foto</span></div><span class="mu sm">${g.data ? dataLonga(g.data) : "Criada em " + quando(g.createdAt)}${g.listar === false ? " · fora da página de álbuns" : ""}</span></button>`).join("") : `<p class="mu">Nenhuma galeria ainda.</p>`}`;
  $("#gs").onchange = e => { $("#gsb").hidden = !e.target.checked; if (e.target.checked) $("#gsv").focus(); };
  $("#cpa").onclick = e => copiar(e.target, albunsLink());
  $("#criar").onclick = async () => {
    const title = $("#gt").value.trim(), price = Math.round(Number($("#gp").value) * 100) / 100;
    if (!title) return $("#gerr").textContent = "Dê um nome para a galeria.";
    if (!(price >= 1)) return $("#gerr").textContent = "O preço precisa ser de pelo menos R$ 1,00.";
    const tiers = DEF_TIERS.map((_, i) => ({ min: Math.round(+$(`#tm${i}`).value), pct: Math.round(+$(`#tp${i}`).value) })).filter(t => t.min >= 2 && t.pct > 0 && t.pct < 100);
    const protegida = $("#gs").checked, senha = $("#gsv").value.trim();
    if (protegida && senha.length < 4) return $("#gerr").textContent = "A senha precisa ter pelo menos 4 letras ou números.";
    $("#criar").disabled = true;
    try {
      const r = doc(collection(db, "galerias"));
      if (protegida) await setDoc(doc(db, "senhasGaleria", r.id), { senha, acesso: novaChave() });
      await setDoc(r, { title, price, tiers, data: $("#gd").value || hojeISO(), listar: $("#gl").checked, protegida, createdAt: serverTimestamp() });
      S.gid = r.id; await carregarGalerias(); ir("galeria");
    } catch (e) { $("#gerr").textContent = "Não deu para criar: " + (e.code || e.message); $("#criar").disabled = false; }
  };
  app.querySelectorAll("[data-g]").forEach(b => b.onclick = () => { S.gid = b.dataset.g; S.sel.clear(); S.del = false; ir("galeria"); });
}

// --- Dentro da galeria ---
async function vGaleria() {
  const g = G(); if (!g) return ir("gal");
  app.innerHTML = `<div class="spin"></div>`;
  await carregarFotos(g.id);
  const pedidos = (await carregarPedidos()).filter(o => o.galeria === g.id);
  let sg = g.protegida ? (await getDoc(doc(db, "senhasGaleria", g.id))).data() || null : null;
  acaoVisor = { rotulo: p => g.capaId === p.id ? "★ Capa do álbum" : "☆ Usar como capa",
    fazer: async p => { await setDoc(doc(db, "galerias", g.id), { capaId: p.id }, { merge: true }); g.capaId = p.id; toast("Capa do álbum escolhida ✓"); } };
  S.vendidas = new Set(pedidos.filter(o => o.status === "paid").flatMap(o => o.photoIds));
  const desenhar = () => {
    const n = S.sel.size, p = preco(g, n);
    app.innerHTML = `<button class="b g" id="bk">← Galerias</button>
    <h1>${esc(g.title)}</h1>${tabela(g)}
    <p class="mu sm">${S.fotos.length} foto(s) · ${pedidos.filter(o => o.status === "paid").length} venda(s)</p>
    <div class="row" style="margin:12px 0">
      <label class="b" for="add" style="margin:0">＋ Adicionar fotos</label>
      <label class="b s" for="cam" style="margin:0">📷 Câmera</label>
    </div>
    <input id="add" type="file" accept="image/*" multiple hidden><input id="cam" type="file" accept="image/*" capture="environment" hidden>
    <div id="up" hidden class="card st"><p class="sm" id="upt" style="margin:0"></p><div class="bar"><i id="upb"></i></div></div>
    ${S.del ? `<div class="nt">Modo apagar: toque nas fotos que quer apagar. Fotos já vendidas não podem ser apagadas.</div>` : ""}
    <div style="margin-top:12px">${copiao(S.fotos, S.sel, { del: S.del, vendidas: S.vendidas, vazio: 'Toque em "Adicionar fotos" ou "Câmera".' })}</div>
    ${!S.del && n ? incentivo(g, n) : ""}
    <h2>Link para o cliente escolher</h2>
    <p class="mu sm">O cliente abre no celular, escolhe as fotos e paga sozinho. Não precisa de conta.${g.protegida ? " Este link já leva a senha: quem recebe de você entra direto." : ""}</p>
    <div class="lk">${esc(linkCompartilhar(g, sg))}</div>
    <div class="row" style="margin-top:10px"><button class="b s" id="cpg">Copiar link</button><a class="b s" target="_blank" rel="noopener" href="${esc(waLink("", textoGaleria(g, sg)))}">WhatsApp</a></div>
    <details class="card st" style="margin-top:16px"${S.abrirAj ? " open" : ""}><summary><strong>Ajustes do álbum</strong> <span class="mu sm">data, capa, senha</span></summary>
      <div><label for="ad">Data do evento</label><input id="ad" type="date" value="${esc(g.data || "")}"></div>
      <div class="sm"><strong>Capa:</strong> ${(() => { const c = S.fotos.find(f => f.id === g.capaId) || S.fotos[0]; return c ? `<img src="${esc(c.previewUrl)}" alt="Capa" style="display:block;width:120px;height:80px;object-fit:cover;border-radius:8px;margin:6px 0">` : ""; })()}<span class="mu">Para trocar, abra uma foto (⤢) e toque em "Usar como capa".</span></div>
      <label class="chk"><input type="checkbox" id="al" ${g.listar === false ? "" : "checked"}> Mostrar na página de todos os álbuns</label>
      <label class="chk"><input type="checkbox" id="as2" ${g.protegida ? "checked" : ""}> Proteger com senha</label>
      <div id="asb" ${g.protegida ? "" : "hidden"}><label for="asv">Senha do álbum</label><input id="asv" autocomplete="off" autocapitalize="off" value="${esc((sg && sg.senha) || "")}">
        <p class="sm mu" style="margin:6px 0 0">Se trocar a senha, os links antigos param de funcionar e o app gera um link novo.</p></div>
      <button class="b" id="asg">Salvar ajustes</button><p class="err" id="aerr"></p></details>
    <div class="row" style="margin-top:20px">
      <button class="b s ${S.del ? "" : "rm"}" id="dm">${S.del ? "Sair do modo apagar" : "🗑 Apagar fotos"}</button>
      ${pedidos.some(o => o.status === "paid") ? "" : `<button class="b s rm" id="dg">Apagar galeria</button>`}
    </div>`;
    $("#bk").onclick = () => { S.gid = null; ir("gal"); };
    $("#cpg").onclick = e => copiar(e.target, textoGaleria(g, sg));
    $("#as2").onchange = e => { $("#asb").hidden = !e.target.checked; };
    $("#asg").onclick = async () => {
      const protegida = $("#as2").checked, senha = $("#asv").value.trim();
      if (protegida && senha.length < 4) return $("#aerr").textContent = "A senha precisa ter pelo menos 4 letras ou números.";
      $("#asg").disabled = true;
      try {
        if (protegida) {
          const nova = !sg || sg.senha !== senha ? { senha, acesso: novaChave() } : sg;
          await setDoc(doc(db, "senhasGaleria", g.id), nova); sg = nova;
        } else if (sg) { await deleteDoc(doc(db, "senhasGaleria", g.id)); sg = null; }
        const dados = { data: $("#ad").value || g.data || hojeISO(), listar: $("#al").checked, protegida };
        await setDoc(doc(db, "galerias", g.id), dados, { merge: true }); Object.assign(g, dados);
        toast("Ajustes salvos ✓"); S.abrirAj = true; desenhar(); S.abrirAj = false;
      } catch (e) { $("#aerr").textContent = "Não deu para salvar: " + (e.code || e.message); $("#asg").disabled = false; }
    };
    $("#add").onchange = e => subir([...e.target.files]);
    $("#cam").onchange = e => subir([...e.target.files]);
    $("#dm").onclick = () => { S.del = !S.del; S.sel.clear(); desenhar(); };
    const dg = $("#dg"); if (dg) dg.onclick = () => confirmarDigitando(`Apagar "${g.title}"?`, `As ${S.fotos.length} foto(s) e as cobranças em aberto somem. Isso não dá para desfazer.`, () => apagarGaleria(g, pedidos));
    ligarCopiao(S.fotos, S.sel, desenhar, id => !S.del || !S.vendidas.has(id));
    paybar.hidden = !n;
    paybar.innerHTML = !n ? "" : S.del
      ? `<div><div><div class="pr">${n}</div><div class="sm mu">foto(s) para apagar</div></div><button class="b red" id="pb">Apagar ${n} foto(s)</button></div>`
      : `<div><div><div class="pr">${brl(p.total)}</div><div class="sm mu">${n} foto(s)${p.pct ? ` · −${p.pct}%` : ""}</div></div><button class="b" id="pb">Cobrar</button></div>`;
    const pb = $("#pb"); if (pb) pb.onclick = () => S.del ? apagarFotos(g, [...S.sel], desenhar) : ir("cobrar");
  };
  async function subir(files) {
    if (!files.length) return;
    $("#up").hidden = false;
    let n = S.fotos.reduce((m, p) => Math.max(m, p.n || 0), 0);
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      $("#upt").textContent = `Enviando ${i + 1} de ${files.length}…`; $("#upb").style.width = `${(i / files.length) * 100}%`;
      try {
        const img = await arquivoParaImagem(f);
        let faces = []; try { faces = (await assinaturas(img)).map(d => ({ d })); } catch (e) { console.warn(e); }
        const amostra = await fazerAmostra(img, LOJA.marcaDagua);
        const id = doc(collection(db, "photos")).id, ext = ((f.name || "").split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        await uploadBytes(ref(storage, `originals/${id}.${ext}`), f, { contentType: f.type || "image/jpeg" });
        const pr = ref(storage, `previews/${id}.jpg`);
        await uploadBytes(pr, amostra, { contentType: "image/jpeg", cacheControl: "public,max-age=31536000" });
        n++;
        const foto = { title: `${g.title} ${pad(n)}`, event: g.title, galeria: g.id, n, price: g.price, previewUrl: await getDownloadURL(pr), originalPath: `originals/${id}.${ext}`, width: img.width, height: img.height, faces, createdAt: serverTimestamp() };
        await setDoc(doc(db, "photos", id), foto);
        S.fotos.push({ id, ...foto });
      } catch (e) { console.error(e); toast(`Erro na foto ${i + 1}: ${e.code || e.message}`); }
    }
    toast("Fotos adicionadas"); desenhar();
  }
  desenhar();
}
async function apagarFotos(g, ids, redesenhar) {
  const alvo = S.fotos.filter(p => ids.includes(p.id) && !S.vendidas.has(p.id));
  for (const p of alvo) {
    await Promise.allSettled([deleteObject(ref(storage, p.originalPath)), deleteObject(ref(storage, `previews/${p.id}.jpg`))]);
    await deleteDoc(doc(db, "photos", p.id));
  }
  S.fotos = S.fotos.filter(p => !alvo.includes(p)); S.sel.clear(); S.del = false;
  toast(`${alvo.length} foto(s) apagada(s)`); redesenhar();
}
async function apagarGaleria(g) {
  for (const p of S.fotos) {
    await Promise.allSettled([deleteObject(ref(storage, p.originalPath)), deleteObject(ref(storage, `previews/${p.id}.jpg`))]);
    await deleteDoc(doc(db, "photos", p.id));
  }
  await deleteDoc(doc(db, "galerias", g.id));
  await deleteDoc(doc(db, "senhasGaleria", g.id)).catch(() => {});
  toast(`Galeria "${g.title}" apagada`); S.gid = null; ir("gal");
}

// --- Cobrar: dados do cliente ---
function vCobrar() {
  const g = G(); const ids = [...S.sel]; if (!g || !ids.length) return ir("galeria");
  const p = preco(g, ids.length), fotos = S.fotos.filter(f => S.sel.has(f.id));
  app.innerHTML = `<button class="b g" id="bk">← Voltar às fotos</button>
  <h1>Cobrar <em>${brl(p.total)}</em></h1>
  <p class="mu">${ids.length} foto(s) de ${esc(g.title)}${p.pct ? ` · desconto de ${p.pct}%` : ""}</p>
  <div class="thumbs">${fotos.slice(0, 6).map(f => `<img src="${esc(f.previewUrl)}" alt="">`).join("")}${fotos.length > 6 ? `<span class="mu sm" style="align-self:center">+${fotos.length - 6}</span>` : ""}</div>
  <div class="card st" style="margin-top:14px">
    <div><label for="cn">Nome do cliente</label><input id="cn" autocomplete="off" placeholder="Ex.: Marina"></div>
    <div><label for="ct">WhatsApp</label><input id="ct" type="tel" inputmode="tel" placeholder="(11) 98888-1234"></div>
    <div><label for="ce">E-mail (as fotos vão para ele)</label><input id="ce" type="email" inputmode="email" autocapitalize="off" placeholder="cliente@email.com"></div>
    <button class="b" id="ger">Gerar cobrança</button><p class="err" id="cerr"></p>
  </div>`;
  $("#bk").onclick = () => ir("galeria");
  $("#ger").onclick = async () => {
    const nome = $("#cn").value.trim(), telefone = $("#ct").value, email = $("#ce").value.trim();
    if (!nome) return $("#cerr").textContent = "Digite o nome do cliente.";
    if (!email && telefone.replace(/\D/g, "").length < 10) return $("#cerr").textContent = "Coloque o WhatsApp ou o e-mail para mandar as fotos.";
    const b = $("#ger"); b.disabled = true; b.textContent = "Gerando…"; $("#cerr").textContent = "";
    try {
      const r = await fn("criarCobrancaRua")({ galeria: g.id, photoIds: ids, nome, telefone, email });
      S.pedido = r.data.pedido; S.sel.clear(); ir("cobranca");
    } catch (e) { $("#cerr").textContent = e.message || "Não deu para gerar a cobrança."; b.disabled = false; b.textContent = "Gerar cobrança"; }
  };
}

// --- Cobrança: QR, link, WhatsApp, acompanhar pagamento ---
function vCobranca() {
  app.innerHTML = `<div class="spin"></div>`;
  let ultimo = null, tim = null;
  // Segunda garantia: enquanto aguarda, pergunta ao servidor (que confere no Mercado Pago) a cada 10 s.
  const conferir = async () => { if (ultimo && ultimo.status !== "paid" && ultimo.chave) { try { await fn("entregaFotos")({ pedido: ultimo.id, chave: ultimo.chave }); } catch (e) {} } };
  tim = setInterval(conferir, 10000);
  let manualAberto = false;
  const pararSnap = onSnapshot(doc(db, "orders", S.pedido), s => {
    if (!s.exists()) { app.innerHTML = `<p class="err">Cobrança não encontrada.</p>`; return; }
    const o = { id: s.id, ...s.data() }; ultimo = o;
    if (manualAberto && o.status !== "paid") return; // não apaga a caixa de liberação enquanto digita
    if (!o.pagar) { app.innerHTML = `<div class="spin"></div>`; return; }
    const pago = o.status === "paid";
    app.innerHTML = `<button class="b g" id="bk">← ${o.galeria && S.gals.some(g => g.id === o.galeria) ? "Voltar à galeria" : "Álbuns"}</button>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h1>${esc(o.nome)}</h1><span class="pill ${pago ? "paid" : "wait"}">${pago ? "pago" : o.status === "rejected" ? "recusado" : "aguardando"}</span></div>
    <p class="mu">${o.photoIds.length} foto(s) · ${brl(Math.round(o.total * 100))} · ${esc(o.galeriaTitulo || "")}${o.telefone ? ` · ${esc(fmtFone(o.telefone))}` : ""}${o.email ? ` · ${esc(o.email)}` : ""}</p>
    ${pago ? `
      <div class="okbox"><strong>Pagamento aprovado ✓</strong>${o.method ? ` (${esc(o.method === "bank_transfer" ? "Pix" : o.method === "credit_card" ? "cartão de crédito" : o.method === "debit_card" ? "cartão de débito" : o.method)})` : ""}<br>
      ${o.email ? (o.emailEnviado === false ? `Não deu para enviar o e-mail para ${esc(o.email)}. Mande pelo WhatsApp ou mostre o QR.` : `As fotos foram enviadas para ${esc(o.email)}.`) : "Mande as fotos pelo WhatsApp ou mostre o QR."}</div>
      <h2>O cliente aponta a câmera e baixa as fotos</h2><div class="qr" id="qr"></div>
      <div class="lk">${esc(o.entrega)}</div>
      <div class="row" style="margin-top:10px"><a class="b ok" target="_blank" rel="noopener" href="${esc(waLink(o.telefone, textoFotos(o)))}">Enviar fotos no WhatsApp</a><button class="b s" id="cp">Copiar link</button></div>`
    : `
      <h2>O cliente aponta a câmera e paga</h2><div class="qr" id="qr"></div>
      <p class="mu sm" style="text-align:center">Pix ou cartão. Esta tela muda sozinha quando o pagamento for aprovado.</p>
      <div class="spin"></div>
      <div class="lk">${esc(linkPagar(o))}</div>
      <div class="row" style="margin-top:10px"><a class="b" target="_blank" rel="noopener" href="${esc(waLink(o.telefone, textoCobranca(o)))}">Mandar no WhatsApp</a><button class="b s" id="cp">Copiar link</button></div>
      <button class="b s" id="conf" style="margin-top:10px">Conferir pagamento agora</button>
      <button class="b s" id="man" style="margin-top:10px">Recebi por fora — liberar fotos</button>
      <div class="card st" id="manbox" hidden style="margin-top:10px">
        <div><label for="mf">Como o cliente pagou?</label><select id="mf"><option value="dinheiro">Dinheiro</option><option value="pix">Pix direto para mim</option><option value="cartao">Cartão na maquininha</option><option value="outro">Outro</option></select></div>
        <div><label for="ms">Senha de liberação</label><input id="ms" type="password" autocomplete="off"></div>
        <div class="row"><button class="b ok" id="mok">Liberar fotos</button><button class="b g" id="mx">Cancelar</button></div>
      </div>
      ${o.email ? `<a class="b s" style="margin-top:10px" href="mailto:${esc(o.email)}?subject=${encodeURIComponent("Suas fotos")}&body=${encodeURIComponent(textoCobranca(o))}">Mandar por e-mail</a>` : ""}`}`;
    qr($("#qr"), pago ? o.entrega : linkPagar(o));
    $("#cp").onclick = e => copiar(e.target, pago ? textoFotos(o) : textoCobranca(o));
    $("#bk").onclick = () => { if (o.galeria && S.gals.some(g => g.id === o.galeria)) { S.gid = o.galeria; ir("galeria"); } else ir("alb"); };
    const mb = $("#man"); if (mb) {
      mb.onclick = () => { manualAberto = true; mb.hidden = true; $("#manbox").hidden = false; $("#ms").focus(); };
      $("#mx").onclick = () => { manualAberto = false; $("#manbox").hidden = true; mb.hidden = false; $("#ms").value = ""; };
      $("#mok").onclick = async e => {
        const senha = $("#ms").value; if (!senha) { toast("Digite a senha"); return; }
        const bt = e.target; bt.disabled = true; bt.textContent = "Liberando…";
        try { await fn("liberarManual")({ pedido: o.id, senha, forma: $("#mf").value }); manualAberto = false; toast("Fotos liberadas ✓"); }
        catch (er) { bt.disabled = false; bt.textContent = "Liberar fotos"; toast(er.message || "Não deu para liberar"); }
      };
    }
    const cf = $("#conf"); if (cf) cf.onclick = async () => { cf.disabled = true; cf.textContent = "Conferindo no Mercado Pago…"; await conferir(); setTimeout(() => { if (cf.isConnected) { cf.disabled = false; cf.textContent = "Conferir pagamento agora"; toast("Ainda não aparece como pago"); } }, 2500); };
  }, e => { app.innerHTML = `<p class="err">Erro: ${esc(e.code || e.message)}</p>`; });
  setTimeout(conferir, 1500);
  S.parar = () => { pararSnap(); clearInterval(tim); };
}

// --- Banco de álbuns (cobranças) ---
async function vAlbuns() {
  app.innerHTML = `<div class="spin"></div>`;
  const todos = await carregarPedidos();
  const desenhar = () => {
    const q = S.busca.trim().toLowerCase(), qd = q.replace(/\D/g, "");
    const lista = todos.filter(o => (S.filtro === "all" || (S.filtro === "paid" ? o.status === "paid" : o.status !== "paid")) &&
      (!q || (o.nome || "").toLowerCase().includes(q) || (o.email || "").includes(q) || (o.galeriaTitulo || "").toLowerCase().includes(q) || (qd.length >= 3 && (o.telefone || "").includes(qd))));
    const res = document.getElementById("res");
    const html = lista.length ? lista.map(o => `<button class="it" data-o="${esc(o.id)}">
      <div style="display:flex;justify-content:space-between;gap:10px"><strong>${esc(o.nome)}</strong><span class="pill ${o.status === "paid" ? "paid" : "wait"}">${o.status === "paid" ? "pago" : o.status === "rejected" ? "recusado" : "aguardando"}</span></div>
      <span class="mu sm">${quando(o.createdAt)} · ${esc(o.galeriaTitulo || "")}<br>${o.photoIds.length} foto(s) · ${brl(Math.round(o.total * 100))}${o.telefone ? " · " + esc(fmtFone(o.telefone)) : ""}</span></button>`).join("") : `<p class="mu">Nenhum álbum encontrado.</p>`;
    if (res) { res.innerHTML = html; } else {
      app.innerHTML = `<h1>Banco de <em>álbuns</em></h1><p class="mu">Cada cobrança vira o álbum do cliente. Abra para reenviar o link quando ele pedir.</p>
      <div class="card st"><div><label for="bq">Buscar</label><input id="bq" type="search" placeholder="Nome, telefone, e-mail ou galeria" value="${esc(S.busca)}"></div>
      <div class="tabs"><button data-f="all">Todos</button><button data-f="paid">Pagos</button><button data-f="wait">Aguardando</button></div></div>
      <div id="res" style="margin-top:12px">${html}</div>`;
      $("#bq").oninput = e => { S.busca = e.target.value; desenhar(); };
      app.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { S.filtro = b.dataset.f; desenhar(); });
    }
    app.querySelectorAll("[data-f]").forEach(b => b.classList.toggle("on", b.dataset.f === S.filtro));
    app.querySelectorAll("[data-o]").forEach(b => b.onclick = () => { S.pedido = b.dataset.o; ir("cobranca"); });
  };
  desenhar();
}

// --- Vendas (relatório interno, só o fotógrafo) ---
const PERIODOS = [["hoje", "Hoje"], ["3", "3 dias"], ["7", "7 dias"], ["15", "15 dias"], ["30", "30 dias"], ["180", "6 meses"], ["365", "1 ano"], ["tudo", "Tudo"]];
const FORMA = { bank_transfer: "Pix", pix: "Pix", credit_card: "Cartão de crédito", debit_card: "Cartão de débito", account_money: "Saldo Mercado Pago", ticket: "Boleto", prepaid_card: "Cartão pré-pago" };
const formaPag = o => o.manual ? (o.method || "Por fora") : (FORMA[o.method] || o.method || "Mercado Pago");
const dataVenda = o => { const t = o.paidAt || o.createdAt; return t && t.toDate ? t.toDate() : new Date(0); };
function inicioPeriodo(p) {
  if (p === "tudo") return new Date(0);
  const d = new Date();
  if (p === "hoje") { d.setHours(0, 0, 0, 0); return d; }
  d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (Number(p) - 1)); return d;   // inclui o dia de hoje
}
async function vVendas() {
  app.innerHTML = `<div class="spin"></div>`;
  const [ps, fs] = await Promise.all([
    getDocs(query(collection(db, "orders"), where("status", "==", "paid"))),
    getDocs(collection(db, "photos"))
  ]);
  const fotos = new Map(fs.docs.map(d => [d.id, d.data()]));
  const vendas = ps.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => dataVenda(b) - dataVenda(a));
  const desenhar = () => {
    const ini = inicioPeriodo(S.periodo);
    const lista = vendas.filter(o => dataVenda(o) >= ini);
    const total = lista.reduce((s, o) => s + Math.round(Number(o.total || 0) * 100), 0);
    const nFotos = lista.reduce((s, o) => s + (o.photoIds || []).length, 0);
    let diaAnt = "";
    const itens = lista.map(o => {
      const dt = dataVenda(o);
      const dia = dt.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
      const cab = dia !== diaAnt ? `<p class="dia">${esc(dia)}</p>` : ""; diaAnt = dia;
      const minis = (o.photoIds || []).map(id => { const f = fotos.get(id); return f && f.previewUrl ? `<img src="${esc(f.previewUrl)}" alt="${esc(f.title || "")}" loading="lazy" draggable="false">` : `<i title="Foto apagada"></i>`; }).join("");
      return `${cab}<div class="venda">
        <div class="top"><div><strong>${esc(o.nome || "Cliente")}</strong><br><span class="mu sm">${dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · ${esc(formaPag(o))}${o.galeriaTitulo ? " · " + esc(o.galeriaTitulo) : ""}</span></div>
        <div class="val">${brl(Math.round(Number(o.total || 0) * 100))}</div></div>
        <div class="mu sm" style="margin-top:6px">${(o.photoIds || []).length} foto(s)${o.email ? " · " + esc(o.email) : ""}${o.telefone ? " · " + esc(fmtFone(o.telefone)) : ""}</div>
        <div class="mini">${minis}</div>
        <div class="acts">${o.telefone ? `<a target="_blank" rel="noopener" href="${esc(waLink(o.telefone, `Olá, ${o.nome || ""}!`))}">WhatsApp</a>` : ""}${o.email ? `<a href="mailto:${esc(o.email)}">E-mail</a>` : ""}${o.tipo === "rua" ? `<button data-o="${esc(o.id)}">Abrir álbum</button>` : ""}</div>
      </div>`;
    }).join("");
    app.innerHTML = `<h1>Minhas <em>vendas</em></h1><p class="mu">Relatório interno: só você vê esta tela.</p>
      <div class="periodos" role="tablist">${PERIODOS.map(([k, t]) => `<button data-p="${k}" class="${S.periodo === k ? "on" : ""}">${t}</button>`).join("")}</div>
      <div class="kpis">
        <div class="kpi big"><span>Total recebido</span><b>${brl(total)}</b></div>
        <div class="kpi"><span>Vendas</span><b>${lista.length}</b></div>
        <div class="kpi"><span>Fotos vendidas</span><b>${nFotos}</b></div>
        <div class="kpi"><span>Média por venda</span><b>${brl(lista.length ? Math.round(total / lista.length) : 0)}</b></div>
        <div class="kpi"><span>Por foto</span><b>${brl(nFotos ? Math.round(total / nFotos) : 0)}</b></div>
      </div>
      ${itens || `<p class="mu" style="text-align:center;padding:20px">Nenhuma venda neste período.</p>`}`;
    app.querySelectorAll("[data-p]").forEach(b => b.onclick = () => { S.periodo = b.dataset.p; desenhar(); });
    app.querySelectorAll("[data-o]").forEach(b => b.onclick = () => { S.pedido = b.dataset.o; ir("cobranca"); });
  };
  desenhar();
}

// --- Ajustes ---
function vAjustes() {
  app.innerHTML = `<h1><em>Ajustes</em></h1>
  <div class="card st"><p class="mu sm" style="margin:0">Vão no fim das mensagens de WhatsApp. Ficam salvos neste aparelho.</p>
    <div><label for="ai">Seu Instagram</label><input id="ai" placeholder="@seuinstagram" value="${esc(cfg.insta)}"></div>
    <div><label for="as">Seu site</label><input id="as" value="${esc(cfg.site)}"></div>
    <button class="b" id="sv">Salvar</button></div>
  <div class="card st" style="margin-top:14px"><p style="margin:0"><strong>Relatórios e backup</strong></p>
    <p class="mu sm" style="margin:0">Automático: backup toda segunda às 6h e relatório do mês todo dia 1º às 7h, no seu e-mail. O backup também vai para a pasta FotoPix do Google Drive.</p>
    <button class="b s" id="rmA">Receber relatório deste mês agora</button>
    <button class="b s" id="rmP">Receber relatório do mês passado</button>
    <button class="b s" id="bkp">Fazer backup agora</button></div>
  <div class="card st" style="margin-top:14px;border-color:#f0c9c2"><p style="margin:0"><strong>Apagar todos os dados</strong></p>
    <p class="mu sm" style="margin:0">Apaga TODOS os álbuns, fotos, cobranças e vendas do app (por exemplo, depois dos testes). O dinheiro que já entrou no Mercado Pago não muda. Não dá para desfazer.</p>
    <button class="b s rm" id="zap">Apagar tudo</button></div>
  <div class="card st" style="margin-top:14px"><p style="margin:0">Conectado como <strong>${esc(auth.currentUser && auth.currentUser.email)}</strong></p>
    <p class="mu sm" style="margin:0">Dica: no celular, use "Adicionar à tela de início" do navegador para abrir o FotoPix como um app.</p>
    <a class="b s" href="index.html">Ver a loja do site</a><button class="b s rm" id="out">Sair</button></div>`;
  $("#sv").onclick = () => { cfg.insta = $("#ai").value; cfg.site = $("#as").value.trim(); salvarCfg(); toast("Salvo"); };
  $("#out").onclick = () => sair();
  const rodar = (id, nome, dados, ok) => $(id).onclick = async e => {
    const bt = e.target, txt = bt.textContent; bt.disabled = true; bt.textContent = "Enviando…";
    try { const r = (await fn(nome)(dados)).data; toast(ok(r)); }
    catch (er) { toast(er.message || "Não deu certo"); }
    bt.disabled = false; bt.textContent = txt;
  };
  rodar("#rmA", "relatorioAgora", { mes: "atual" }, r => `Relatório de ${r.mes} enviado para o seu e-mail ✓`);
  rodar("#rmP", "relatorioAgora", { mes: "anterior" }, r => `Relatório de ${r.mes} enviado para o seu e-mail ✓`);
  rodar("#bkp", "backupAgora", {}, r => `Backup enviado para o seu e-mail ✓ (${r.pedidos} pedidos)`);
  $("#zap").onclick = () => confirmarDigitando("Apagar todos os dados?", "Todos os álbuns, fotos, cobranças e vendas do app vão sumir para sempre. Os backups que já estão no seu Google Drive continuam lá.", async () => {
    const bt = $("#zap"); bt.disabled = true; bt.textContent = "Apagando… (pode levar 1 minuto)";
    try { const r = (await fn("limparTudo")({ confirma: "APAGAR TUDO" })).data; toast(`Pronto: ${r.galerias} álbum(ns), ${r.photos} foto(s) e ${r.orders} pedido(s) apagados ✓`); S.gals = []; }
    catch (e) { toast(e.message || "Não deu certo"); }
    bt.disabled = false; bt.textContent = "Apagar tudo";
  }, "APAGAR TUDO");
}

// ================== CLIENTE (link da galeria) ==================
// Desenhos do passo a passo (traço fino, cor da marca)
const ICO = {
  escolher: `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10" width="26" height="20" rx="3" fill="#f3efe8"/><circle cx="13" cy="17" r="2.5"/><path d="M7 28l7-7 5 5 4-4 8 8"/><rect x="17" y="18" width="26" height="20" rx="3" fill="#fff"/><path d="M19 36l7-7 5 5 4-4 8 8" opacity=".5"/><circle cx="38" cy="14" r="7" fill="#a9742b" stroke="#a9742b"/><path d="M35 14l2.2 2.2L41 12.4" stroke="#fff"/></svg>`,
  contato: `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="28" height="20" rx="3" fill="#f3efe8"/><path d="M5 13l13 10 13-10"/><rect x="27" y="17" width="16" height="26" rx="4" fill="#fff"/><path d="M33 39h4"/><path d="M31 23h8M31 27h6" opacity=".5"/></svg>`,
  pagar: `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="12" width="30" height="20" rx="3" fill="#f3efe8"/><path d="M4 18h30"/><path d="M9 26h8"/><path d="M36 22l7 7-7 7-7-7z" fill="#fff"/><path d="M33.5 29h5" opacity=".6"/></svg>`,
  receber: `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="14" width="34" height="24" rx="3" fill="#f3efe8"/><path d="M6 16l16 12 16-12"/><rect x="24" y="4" width="18" height="14" rx="2" fill="#fff"/><path d="M26 16l5-5 4 4 2-2 4 4" opacity=".6"/><circle cx="38" cy="36" r="7" fill="#a9742b" stroke="#a9742b"/><path d="M35 36l2.2 2.2L41 34.4" stroke="#fff"/></svg>`
};
function passoAPasso(atual) {
  const it = [
    ["escolher", "Escolha suas fotos", "Toque nas que você mais gostou"],
    ["contato", "Deixe seu contato", "E-mail e WhatsApp para a entrega"],
    ["pagar", "Pague com segurança", "Pix ou cartão, pelo Mercado Pago"],
    ["receber", "Receba no e-mail", "Na hora! Não achou? Olhe a caixa de spam"]
  ];
  return `<ol class="steps" aria-label="Como funciona">${it.map(([k, t, d], i) =>
    `<li class="${i + 1 === atual ? "on" : i + 1 < atual ? "done" : ""}" style="color:var(--acc)"><i>${i + 1}</i>${ICO[k]}<strong style="color:var(--ink)">${t}</strong><span>${d}</span></li>`).join("")}</ol>`;
}
const ICO_MAIL = `<svg viewBox="0 0 24 24" fill="none" stroke="#a9742b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M4 7l8 6 8-6"/></svg>`;
const emailOk = e => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e);

async function modoCliente(gid) {
  proteger();
  $("#marca").innerHTML = `Thiago Botelho <em>Fotografia</em>`;
  document.querySelector(".brand span").textContent = "";
  const gs = await getDoc(doc(db, "galerias", gid));
  if (!gs.exists()) { app.innerHTML = `<p class="eyebrow">Ops</p><h1>Galeria não encontrada</h1><p class="mu">Confira o link com o fotógrafo, ou peça um novo pelo WhatsApp.</p>`; return; }
  const g = { id: gs.id, ...gs.data() };
  // Álbum com senha: a chave do link do fotógrafo (&a=) ou a senha digitada
  const qs = new URLSearchParams(location.search), CH = "fp_a_" + gid;
  if (qs.get("a")) { try { sessionStorage.setItem(CH, JSON.stringify({ acesso: qs.get("a") })); } catch (e) {} history.replaceState(null, "", `app.html?g=${gid}`); }
  let cred = {}; try { cred = JSON.parse(sessionStorage.getItem(CH) || "{}"); } catch (e) {}
  const entrar = async () => {
    try { await carregarFotos(gid, true, cred); try { sessionStorage.setItem(CH, JSON.stringify(cred)); } catch (e) {} return true; }
    catch (e) { if (e.code === "functions/permission-denied" || e.code === "functions/resource-exhausted") return e; throw e; }
  };
  let r = await entrar();
  while (r !== true) {
    const erro = (r && r.details && r.details.senha === "falta") || cred.acesso ? "" : (r.message || "");
    const senha = await pedirSenha(g, erro);
    cred = { senha }; r = await entrar();
  }
  const sel = new Set(); let passo = "escolher";
  const dados = { nome: "", email: "", email2: "", telefone: "" };
  const desenhar = () => {
    const n = sel.size, p = preco(g, n);
    if (passo === "escolher") {
      app.innerHTML = `${g.listar === false ? "" : `<a class="voltar" href="albuns.html">← Todos os álbuns</a>`}<p class="eyebrow">${esc(g.title)}${g.data ? " · " + esc(dataLonga(g.data)) : ""}</p>
      <h1>Oi! Que bom ter você <em>por aqui</em></h1>
      <p class="hello">Foi um prazer registrar esse momento. Escolha com calma as fotos que mais combinam com você. Depois do pagamento, elas chegam no seu e-mail em alta resolução e sem marca d'água.</p>
      ${passoAPasso(1)}
      <h2>Valores</h2>${tabela(g)}${incentivo(g, n)}
      <div style="margin-top:14px">${copiao(S.fotos, sel, { vazio: "As fotos ainda estão sendo enviadas. Volte daqui a pouco." })}</div>
      <p class="sm mu" style="text-align:center;margin-top:12px">Toque no ⤢ para ver a foto maior.</p>
      <p class="assina">Com carinho, Thiago Botelho</p>`;
      ligarCopiao(S.fotos, sel, desenhar);
      paybar.hidden = !n;
      paybar.innerHTML = n ? `<div><div><div class="pr">${brl(p.total)}</div><div class="sm mu">${n} foto(s)${p.pct ? ` · −${p.pct}%` : ""}</div></div><button class="b" id="pb">Continuar →</button></div>` : "";
      if (n) $("#pb").onclick = () => { passo = "dados"; desenhar(); scrollTo(0, 0); };
    } else {
      paybar.hidden = true;
      const fotosSel = S.fotos.filter(f => sel.has(f.id));
      app.innerHTML = `<button class="b g" id="bk">← Voltar às fotos</button>
      ${passoAPasso(2)}
      <h1>Quase <em>lá!</em></h1>
      <p class="mu">${n} foto(s)${p.pct ? ` com ${p.pct}% de desconto` : ""} · <strong style="color:var(--ink)">${brl(p.total)}</strong></p>
      <div class="resumo">${fotosSel.map(f => `<img src="${esc(f.previewUrl)}" alt="" draggable="false">`).join("")}</div>
      <div class="card st" style="margin-top:14px">
        <div><label for="cn">Seu nome</label><input id="cn" autocomplete="name" value="${esc(dados.nome)}"></div>
        <div><label for="ce">Seu e-mail</label><input id="ce" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="voce@exemplo.com" value="${esc(dados.email)}"></div>
        <div><label for="ce2">Confirme seu e-mail</label><input id="ce2" type="email" inputmode="email" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Digite o e-mail de novo" value="${esc(dados.email2)}"><div class="hint" id="h2"></div></div>
        <div><label for="ct">Seu WhatsApp</label><input id="ct" type="tel" inputmode="tel" autocomplete="tel" placeholder="(00) 00000-0000" value="${esc(dados.telefone)}"></div>
        <div class="mail">${ICO_MAIL}<div>As fotos chegam <strong>nesse e-mail</strong> logo depois do pagamento. Se não aparecerem na caixa de entrada, olhe em <strong>Spam</strong> ou <strong>Promoções</strong>.</div></div>
        <button class="b" id="pg">Ir para o pagamento · ${brl(p.total)}</button><p class="err" id="cerr"></p>
        <p class="sm mu" style="margin:0;text-align:center">Pix (na própria página) ou cartão. Assim que o pagamento cair, as fotos são liberadas na hora.</p></div>`;
      const ce = $("#ce"), ce2 = $("#ce2"), h2 = $("#h2");
      const conferir = () => {
        const a = ce.value.trim().toLowerCase(), b = ce2.value.trim().toLowerCase();
        ce2.classList.remove("bad"); h2.className = "hint"; h2.textContent = "";
        if (!b) return;
        if (a === b && emailOk(a)) { h2.className = "hint ok"; h2.textContent = "✓ Os e-mails conferem"; }
        else if (b.length >= a.length || !a.startsWith(b)) { h2.className = "hint no"; h2.textContent = "Os e-mails estão diferentes"; }
      };
      ["cn", "ce", "ce2", "ct"].forEach(id => $("#" + id).addEventListener("input", () => {
        dados.nome = $("#cn").value; dados.email = ce.value; dados.email2 = ce2.value; dados.telefone = $("#ct").value; conferir();
      }));
      conferir();
      $("#bk").onclick = () => { passo = "escolher"; desenhar(); };
      $("#pg").onclick = async () => {
        const nome = $("#cn").value.trim(), email = ce.value.trim().toLowerCase(), email2 = ce2.value.trim().toLowerCase(), telefone = $("#ct").value;
        const erro = (t, el) => { $("#cerr").textContent = t; if (el) { el.classList.add("bad"); el.focus(); } };
        app.querySelectorAll("input").forEach(i => i.classList.remove("bad"));
        if (!nome) return erro("Digite seu nome.", $("#cn"));
        if (!emailOk(email)) return erro("Digite um e-mail válido. É nele que as fotos chegam.", ce);
        if (email !== email2) return erro("Os dois e-mails estão diferentes. Confira, por favor.", ce2);
        if (telefone.replace(/\D/g, "").length < 10) return erro("Digite seu WhatsApp com DDD.", $("#ct"));
        const b = $("#pg"); b.disabled = true; b.textContent = "Preparando o pagamento…"; $("#cerr").textContent = "";
        try { const r = await fn("criarCobrancaRua")({ galeria: g.id, photoIds: [...sel], nome, email, telefone }); location.href = r.data.entrega || r.data.pagar; }
        catch (e) { $("#cerr").textContent = e.message || "Não deu para abrir o pagamento."; b.disabled = false; b.textContent = `Ir para o pagamento · ${brl(p.total)}`; }
      };
    }
  };
  desenhar();
}

// Tela de senha (álbum protegido)
function pedirSenha(g, erro) {
  return new Promise(ok => {
    app.innerHTML = `${g.listar === false ? "" : `<a class="voltar" href="albuns.html">← Todos os álbuns</a>`}
      <div class="cadeado"><svg viewBox="0 0 48 48" fill="none" stroke="#a9742b" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><rect x="10" y="21" width="28" height="20" rx="4" fill="#f3efe8"/><path d="M16 21v-6a8 8 0 0116 0v6"/><circle cx="24" cy="31" r="2.6" fill="#a9742b"/></svg></div>
      <p class="eyebrow" style="text-align:center">${esc(g.title)}${g.data ? " · " + esc(dataLonga(g.data)) : ""}</p>
      <h1 style="text-align:center">Álbum <em>protegido</em></h1>
      <p class="hello" style="text-align:center;margin:0 auto">Digite a senha que o fotógrafo enviou para você.</p>
      <form class="card st" id="fs" style="max-width:380px;margin:18px auto 0">
        <div><label for="sv">Senha</label><input id="sv" autocomplete="off" autocapitalize="off" spellcheck="false" required></div>
        <button class="b">Entrar no álbum</button><p class="err" id="se">${esc(erro || "")}</p>
        <p class="sm mu" style="margin:0;text-align:center">Não tem a senha? Peça ao fotógrafo pelo WhatsApp.</p></form>`;
    $("#sv").focus();
    $("#fs").onsubmit = e => { e.preventDefault(); const v = $("#sv").value.trim(); if (!v) return; e.target.querySelector("button").disabled = true; e.target.querySelector("button").textContent = "Conferindo…"; ok(v); };
  });
}

// Página pública com todos os álbuns
async function modoAlbuns() {
  proteger();
  $("#marca").innerHTML = `Thiago Botelho <em>Fotografia</em>`;
  document.querySelector(".brand span").textContent = "";
  document.title = "Álbuns de fotos — Thiago Botelho Fotografia";
  app.innerHTML = `<div class="spin"></div>`;
  const albuns = (await fn("listarAlbuns")()).data.albuns;
  const cartao = a => `<a class="alb" href="app.html?g=${esc(a.id)}">
      <div class="capa">${a.capa ? `<img src="${esc(a.capa)}" alt="" loading="lazy" draggable="false">` : `<div class="tranca"><svg viewBox="0 0 48 48" fill="none" stroke="#a9742b" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><rect x="10" y="21" width="28" height="20" rx="4" fill="#fff"/><path d="M16 21v-6a8 8 0 0116 0v6"/><circle cx="24" cy="31" r="2.6" fill="#a9742b"/></svg></div>`}${a.protegida ? `<span class="sel">🔒 Com senha</span>` : ""}</div>
      <div class="info"><strong>${esc(a.title)}</strong><span>${esc(dataLonga(a.data))} · ${a.fotos} foto${a.fotos === 1 ? "" : "s"}</span></div></a>`;
  const desenhar = (filtro = "") => {
    const f = filtro.trim().toLowerCase();
    const lista = f ? albuns.filter(a => a.title.toLowerCase().includes(f) || dataLonga(a.data).toLowerCase().includes(f)) : albuns;
    $("#grade").innerHTML = lista.map(cartao).join("") || `<p class="mu" style="grid-column:1/-1;text-align:center;padding:20px">${albuns.length ? "Nenhum álbum com esse nome." : "Nenhum álbum disponível no momento. Volte em breve!"}</p>`;
  };
  app.innerHTML = `<p class="eyebrow">Álbuns de fotos</p>
    <h1>Encontre as suas <em>fotos</em></h1>
    <p class="hello">Escolha o álbum do seu evento ou passeio pelo nome e pela data. Dentro dele você escolhe as fotos e recebe no e-mail, em alta resolução.</p>
    ${albuns.length > 4 ? `<div style="margin-top:16px"><input id="busca" type="search" placeholder="Buscar pelo nome ou pela data" aria-label="Buscar álbum"></div>` : ""}
    <div class="grade" id="grade"></div>
    <p class="assina">Com carinho, Thiago Botelho</p>`;
  desenhar();
  const b = $("#busca"); if (b) b.oninput = () => desenhar(b.value);
}

// ================== INÍCIO ==================
if (!avisoConfig()) {
  const qs0 = new URLSearchParams(location.search), gid = qs0.get("g");
  if (qs0.has("albuns")) modoAlbuns().catch(e => app.innerHTML = `<p class="err">Erro: ${esc(e.message)}</p>`);
  else if (gid) modoCliente(gid).catch(e => app.innerHTML = `<p class="err">Erro: ${esc(e.message)}</p>`);
  else aoMudarLogin(u => {
    if (S.parar) { S.parar(); S.parar = null; }
    const ok = u && u.email === LOJA.adminEmail;
    $("#quem").textContent = u ? u.email : "";
    nav.hidden = !ok; paybar.hidden = true;
    if (ok) return ir(S.view === "cobranca" ? "alb" : "gal");
    app.innerHTML = `<h1>Venda suas fotos <em>na hora</em></h1>
      <p class="mu">Suba as fotos, o cliente escolhe no copião, você cobra por Pix ou cartão e as fotos chegam no e-mail e no WhatsApp dele.</p>
      ${u ? `<p class="err">A conta ${esc(u.email)} não é a do fotógrafo.</p>` : ""}
      <button class="b" id="in">${u ? "Entrar com outra conta" : "Entrar com Google"}</button>`;
    $("#in").onclick = async () => { try { if (u) await sair(); await entrar(); } catch (e) { toast(e.message); } };
  });
}
