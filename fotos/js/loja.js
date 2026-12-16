import { db, fn, auth, entrar, configurado, avisoConfig, ligarCabecalho, esc, brl } from "./firebase.js";
import { LOJA } from "./config.js";
import { proteger } from "./protect.js";
import { assinaturas, arquivoParaImagem, carregarRosto } from "./face.js";

const $ = id => document.getElementById(id);
proteger();
let fotos = [], comprados = new Set(), filtroRosto = null;
let carrinho = new Set();
try { carrinho = new Set(JSON.parse(localStorage.getItem("carrinho") || "[]")); } catch (e) {}
const salvarCarrinho = () => { try { localStorage.setItem("carrinho", JSON.stringify([...carrinho])); } catch (e) {} };

const abrir = id => $(id).classList.add("on");
document.querySelectorAll(".modal").forEach(m => m.addEventListener("click", e => {
  if (e.target === m || e.target.closest("[data-fechar]")) m.classList.remove("on");
}));

function desenhar() {
  const ev = $("evento").value;
  let lista = filtroRosto || fotos;
  if (ev) lista = lista.filter(p => p.event === ev);
  $("grid").innerHTML = lista.map(p => `<div class="ph">
    <img src="${esc(p.previewUrl)}" alt="${esc(p.title)}" data-v="${esc(p.id)}" loading="lazy" draggable="false">
    <div class="info"><div>${esc(p.title)}<small>${esc(p.event || "")} · ${brl(p.price)}</small></div>
    ${comprados.has(p.id) ? '<a class="tag" href="minhas-fotos.html">Comprada</a>'
      : `<button class="${carrinho.has(p.id) ? "no" : "borda"}" data-a="${esc(p.id)}">${carrinho.has(p.id) ? "No carrinho" : "Comprar"}</button>`}
    </div></div>`).join("");
  $("vazio").hidden = lista.length > 0;
  $("cnt").textContent = carrinho.size;
}

$("grid").addEventListener("click", e => {
  const a = e.target.closest("[data-a]"), v = e.target.closest("[data-v]");
  if (a) { const id = a.dataset.a; carrinho.has(id) ? carrinho.delete(id) : carrinho.add(id); salvarCarrinho(); desenhar(); }
  else if (v) { $("imgGrande").src = v.src; abrir("mGrande"); }
});
$("evento").onchange = desenhar;

// Carrinho e pagamento
$("btnCarrinho").onclick = () => {
  const itens = fotos.filter(p => carrinho.has(p.id));
  const total = itens.reduce((s, p) => s + Number(p.price), 0);
  $("itens").innerHTML = itens.length
    ? itens.map(p => `<div class="linha"><span>${esc(p.title)}</span><span>${brl(p.price)}</span></div>`).join("") +
      `<div class="linha tot"><span>Total</span><span>${brl(total)}</span></div>`
    : '<p class="nota">Seu carrinho está vazio. Toque em "Comprar" nas fotos que quiser.</p>';
  $("pagar").disabled = !itens.length;
  $("erroPag").textContent = "";
  abrir("mCarrinho");
};
$("pagar").onclick = async () => {
  const b = $("pagar");
  try {
    if (!auth.currentUser) await entrar();
    b.disabled = true; b.textContent = "Abrindo o Mercado Pago…";
    const ids = fotos.filter(p => carrinho.has(p.id) && !comprados.has(p.id)).map(p => p.id);
    const r = await fn("criarCheckout")({ photoIds: ids });
    carrinho.clear(); salvarCarrinho();
    location.href = r.data.url;
  } catch (e) {
    $("erroPag").textContent = e.message || "Não foi possível iniciar o pagamento.";
    b.disabled = false; b.textContent = "Pagar com Mercado Pago";
  }
};

// Busca pela selfie
$("btnRosto").onclick = () => { abrir("mRosto"); };
$("consente").onchange = e => {
  $("selfie").disabled = !e.target.checked;
  if (e.target.checked) { $("statusRosto").textContent = "Preparando o reconhecimento facial…"; carregarRosto().then(() => $("statusRosto").textContent = "Pronto. Escolha a selfie.").catch(err => $("statusRosto").textContent = err.message); }
};
$("selfie").onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  $("statusRosto").textContent = "Procurando você nas fotos…";
  try {
    const img = await arquivoParaImagem(f);
    const rostos = await assinaturas(img);
    if (!rostos.length) { $("statusRosto").textContent = "Não encontrei um rosto na selfie. Tente outra, mais de perto e com boa luz."; return; }
    // O servidor compara a assinatura do rosto (128 números); a selfie não sai do celular
    const ids = (await fn("buscarRosto")({ d: Array.from(rostos[0]), limiar: LOJA.limiarRosto })).data.ids;
    const porId = new Map(fotos.map(p => [p.id, p]));
    filtroRosto = ids.map(id => porId.get(id)).filter(Boolean);
    $("txtRosto").textContent = filtroRosto.length ? `Você aparece em ${filtroRosto.length} foto(s)` : "Nenhuma foto encontrada com o seu rosto";
    $("filtroRosto").hidden = false;
    $("mRosto").classList.remove("on");
    e.target.value = "";
    desenhar();
  } catch (err) { $("statusRosto").textContent = err.message || "Erro no reconhecimento facial."; }
};
$("verTodas").onclick = () => { filtroRosto = null; $("filtroRosto").hidden = true; desenhar(); };

// Início
if (!avisoConfig()) {
  ligarCabecalho(async u => {
    comprados = new Set();
    if (u) {
      try {
        const r = await fn("minhasFotos")({ soIds: true });
        r.data.fotos.forEach(f => comprados.add(f.id));
      } catch (e) {}
    }
    desenhar();
  });
  fotos = (await fn("fotosDaLoja")()).data.fotos;
  [...new Set(fotos.map(p => p.event).filter(Boolean))].sort().forEach(ev => {
    const o = document.createElement("option"); o.value = ev; o.textContent = ev; $("evento").append(o);
  });
  desenhar();
}
