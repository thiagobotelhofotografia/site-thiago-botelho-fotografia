// Página de entrega do cliente: abre pelo link com chave (sem login).
// Quando o cliente volta do Mercado Pago, mostra uma janela de "aguarde" até as fotos serem liberadas.
import { fn, avisoConfig, esc } from "./firebase.js";
const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search), p = q.get("p") || "", k = q.get("k") || "";
// O Mercado Pago devolve o cliente com estes parâmetros depois do pagamento
const statusMP = q.get("collection_status") || q.get("status") || "";
const voltouDoMP = !!(q.get("payment_id") || q.get("collection_id") || statusMP);
let lista = [], tentativas = 0, inicio = Date.now();

const passo = (id, estado) => { $(id).className = estado; };
function abrirEspera() {
  if (!$("espera").hidden) return;
  $("espera").hidden = false;
  if (statusMP === "approved") {
    $("e-tit").textContent = "Pagamento confirmado!";
    passo("e1", "ok"); passo("e2", "vai"); passo("e3", "");
  } else {
    $("e-tit").textContent = "Confirmando seu pagamento";
    $("e-sub").textContent = "Aguarde um instante nesta página. Assim que o Mercado Pago confirmar, suas fotos são liberadas.";
    passo("e1", "vai"); passo("e2", ""); passo("e3", "");
  }
}
function fecharEspera(depois) {
  if ($("espera").hidden) return depois();
  $("e-tit").textContent = "Prontinho!";
  $("e-sub").textContent = "Suas fotos foram liberadas e enviadas para o seu e-mail.";
  $("e-nao").textContent = "Abrindo suas fotos…";
  passo("e1", "ok"); passo("e2", "ok"); passo("e3", "ok");
  $("anel").classList.add("pronto");
  setTimeout(() => { $("espera").hidden = true; depois(); }, 1800);
}

function mostrar(fotos, nome) {
  lista = fotos;
  const primeiro = (nome || "").trim().split(/\s+/)[0];
  $("eyebrow").textContent = "Pagamento aprovado";
  $("titulo").innerHTML = primeiro ? `Oba, ${esc(primeiro)}! Suas fotos <em>chegaram</em>` : `Suas fotos <em>chegaram</em>`;
  $("sub").textContent = "Estão em alta resolução e sem marca d'água. Toque em \"Baixar\" em cada foto, ou em \"Baixar todas\". Guarde este link: ele funciona sempre que você quiser baixar de novo.";
  $("mail").hidden = false; $("assina").hidden = false;
  $("todas").hidden = fotos.length < 2; $("pagar").hidden = true; $("status").textContent = "";
  $("grid").innerHTML = fotos.map(f => `<div class="ph"><img src="${esc(f.url)}" alt="${esc(f.title)}" loading="lazy">
    <div class="info"><span>${esc(f.title)}</span><a class="b ok" href="${esc(f.download)}">Baixar</a></div></div>`).join("");
}

async function checar() {
  try {
    const r = (await fn("entregaFotos")({ pedido: p, chave: k })).data;
    if (r.status === "paid") return fecharEspera(() => mostrar(r.fotos, r.nome));
    if (r.status === "rejected") {
      $("espera").hidden = true;
      $("eyebrow").textContent = "Ops";
      $("titulo").textContent = "O pagamento não foi aprovado";
      $("sub").textContent = "Fica tranquilo: nada foi cobrado. Você pode tentar de novo com outro meio de pagamento.";
      if (r.pagar) { $("pagar").href = r.pagar; $("pagar").hidden = false; $("pagar").textContent = "Tentar de novo"; }
      return;
    }
    // Ainda pendente
    if (voltouDoMP) {
      abrirEspera();
      const seg = (Date.now() - inicio) / 1000;
      if (seg > 60) {
        $("e-sub").textContent = "O Mercado Pago ainda está confirmando. Às vezes leva alguns minutos.";
        $("e-nao").textContent = "Pode deixar esta página aberta. Se preferir fechar, as fotos chegam no seu e-mail assim que o pagamento for confirmado.";
      }
    } else {
      $("eyebrow").textContent = "Falta pouco";
      $("titulo").innerHTML = `Aguardando o <em>pagamento</em>`;
      $("sub").textContent = "Assim que o pagamento for confirmado, suas fotos aparecem aqui sozinhas e chegam no seu e-mail. No Pix leva poucos segundos.";
      if (r.pagar) { $("pagar").href = r.pagar; $("pagar").hidden = false; $("pagar").textContent = tentativas > 2 ? "Ainda não pagou? Pagar agora" : "Pagar agora"; }
    }
    if (++tentativas < 150) setTimeout(checar, 4000);
    else { $("espera").hidden = true; $("status").textContent = "Ainda não recebemos a confirmação. Se você já pagou, abra este link de novo mais tarde. As fotos também chegam no seu e-mail."; }
  } catch (e) {
    $("espera").hidden = true;
    $("eyebrow").textContent = "Ops";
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

if (!avisoConfig()) { if (voltouDoMP) abrirEspera(); checar(); }
