// Página de entrega do cliente da rua: abre pelo link com chave (sem login).
import { fn, avisoConfig, esc } from "./firebase.js";
const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search), p = q.get("p") || "", k = q.get("k") || "";
let lista = [], tentativas = 0;

function mostrar(fotos, nome) {
  lista = fotos;
  $("titulo").textContent = nome ? `${nome}, suas fotos estão prontas` : "Suas fotos estão prontas";
  $("titulo").style.color = "var(--ok)";
  $("sub").textContent = "Em alta resolução, sem marca d'água. Toque em \"Baixar\" em cada foto, ou em \"Baixar todas\" para baixar cada uma em seu próprio arquivo. Guarde este link: ele funciona sempre que você quiser baixar de novo.";
  $("todas").hidden = fotos.length < 2; $("pagar").hidden = true; $("status").textContent = "";
  $("grid").innerHTML = fotos.map(f => `<div class="ph"><img src="${esc(f.url)}" alt="${esc(f.title)}" loading="lazy">
    <div class="info"><div>${esc(f.title)}</div><a class="btn verde" href="${esc(f.download)}">Baixar</a></div></div>`).join("");
}

async function checar() {
  try {
    const r = (await fn("entregaFotos")({ pedido: p, chave: k })).data;
    if (r.status === "paid") return mostrar(r.fotos, r.nome);
    if (r.status === "rejected") {
      $("titulo").textContent = "Pagamento não aprovado";
      $("sub").textContent = "Nada foi cobrado. Você pode tentar de novo com outro meio de pagamento.";
      if (r.pagar) { $("pagar").href = r.pagar; $("pagar").hidden = false; }
      return;
    }
    $("titulo").textContent = "Confirmando seu pagamento…";
    $("sub").textContent = "Assim que o Mercado Pago confirmar, suas fotos aparecem aqui sozinhas. No Pix isso leva poucos segundos.";
    if (r.pagar && tentativas > 2) { $("pagar").href = r.pagar; $("pagar").hidden = false; $("pagar").textContent = "Ainda não pagou? Pagar agora"; }
    if (++tentativas < 150) setTimeout(checar, 4000);
    else $("status").textContent = "Ainda não recebemos a confirmação. Se você já pagou, abra este link de novo mais tarde.";
  } catch (e) {
    $("titulo").textContent = "Link inválido";
    $("sub").textContent = "Confira o link que o fotógrafo mandou para você.";
  }
}

$("todas").onclick = async () => {
  const b = $("todas"); b.disabled = true;
  for (let i = 0; i < lista.length; i++) {
    $("status").textContent = `Baixando ${i + 1} de ${lista.length}: ${lista[i].fileName}`;
    const f = document.createElement("iframe"); f.style.display = "none"; f.src = lista[i].download;
    document.body.append(f); setTimeout(() => f.remove(), 60000);
    await new Promise(r => setTimeout(r, 1200));
  }
  $("status").textContent = "Pronto! Se o navegador perguntar, permita baixar vários arquivos. As fotos ficam na pasta de Downloads.";
  b.disabled = false;
};

if (!avisoConfig()) checar();
