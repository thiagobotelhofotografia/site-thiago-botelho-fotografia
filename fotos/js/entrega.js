// Página de entrega do cliente: abre pelo link com chave (sem login).
// Quando o cliente volta do Mercado Pago, mostra uma janela de "aguarde" até as fotos serem liberadas.
import { fn, avisoConfig, esc } from "./firebase.js";
const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search), p = q.get("p") || "", k = q.get("k") || "";
// O Mercado Pago devolve o cliente com estes parâmetros depois do pagamento
const statusMP = q.get("collection_status") || q.get("status") || "";
// Só abre a janela de aguarde direto quando o Mercado Pago diz que aprovou (ou está processando o cartão)
const voltouDoMP = ["approved", "in_process"].includes(statusMP);
let lista = [], tentativas = 0, inicio = Date.now(), pagando = false, pixPedido = false;
const brl = v => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const passo = (id, estado) => { $(id).className = estado; };
function abrirEspera(aprovado) {
  if (!$("espera").hidden) return;
  $("espera").hidden = false;
  if (aprovado || statusMP === "approved") {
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
  $("mail").hidden = false; $("assina").hidden = false; $("banner").hidden = false;
  $("todas").hidden = fotos.length < 2; $("pagar").hidden = true; $("status").textContent = "";
  $("grid").innerHTML = fotos.map(f => `<div class="ph"><img src="${esc(f.url)}" alt="${esc(f.title)}" loading="lazy">
    <div class="info"><span>${esc(f.title)}</span><a class="b ok" href="${esc(f.download)}">Baixar</a></div></div>`).join("");
}

async function checar() {
  try {
    const r = (await fn("entregaFotos")({ pedido: p, chave: k })).data;
    if (r.status === "paid") {
      $("pagamento").hidden = true;
      if (pagando) {   // pagou aqui na página: mostra a janela de aguarde
        abrirEspera(true);
        return setTimeout(() => fecharEspera(() => mostrar(r.fotos, r.nome)), 1800);
      }
      return fecharEspera(() => mostrar(r.fotos, r.nome));
    }
    if (r.status === "rejected") {
      $("espera").hidden = true;
      $("eyebrow").textContent = "Ops";
      $("titulo").innerHTML = `O cartão não foi <em>aprovado</em>`;
      $("sub").textContent = "Fica tranquilo: nada foi cobrado. Você pode pagar com Pix aqui mesmo ou tentar outro cartão.";
      telaPagamento(r);
    } else if (voltouDoMP && !pagando) {
      abrirEspera();
      const seg = (Date.now() - inicio) / 1000;
      if (seg > 60) {
        $("e-sub").textContent = "O Mercado Pago ainda está confirmando. Às vezes leva alguns minutos.";
        $("e-nao").textContent = "Pode deixar esta página aberta. Se preferir fechar, as fotos chegam no seu e-mail assim que o pagamento for confirmado.";
      }
    } else {
      $("espera").hidden = true;
      $("eyebrow").textContent = "Falta só o pagamento";
      $("titulo").innerHTML = r.nome ? `${esc(r.nome.trim().split(/\s+/)[0])}, suas fotos estão <em>separadas</em>` : `Suas fotos estão <em>separadas</em>`;
      $("sub").textContent = "Pague com Pix aqui mesmo ou com cartão. Assim que o pagamento cair, esta página libera suas fotos e elas chegam no seu e-mail.";
      telaPagamento(r);
    }
    if (++tentativas < 450) setTimeout(checar, 4000);
    else { $("espera").hidden = true; $("status").textContent = "Ainda não recebemos a confirmação. Se você já pagou, abra este link de novo mais tarde. As fotos também chegam no seu e-mail."; }
  } catch (e) {
    $("espera").hidden = true;
    $("eyebrow").textContent = "Ops";
    $("titulo").textContent = "Link inválido";
    $("sub").textContent = "Confira o link que o fotógrafo mandou para você.";
  }
}

// ---------- Pagamento na própria página ----------
function aba(qual) {
  $("t-pix").classList.toggle("on", qual === "pix"); $("t-cartao").classList.toggle("on", qual === "cartao");
  $("p-pix").hidden = qual !== "pix"; $("p-cartao").hidden = qual !== "cartao";
  if (qual === "pix") gerarPix();
}
function telaPagamento(r) {
  pagando = true;
  if (!$("pagamento").hidden) return;
  $("pagamento").hidden = false;
  $("valor").textContent = brl(r.total || 0);
  $("qtd").textContent = "Total";
  if (r.pagar) $("irCartao").href = r.pagar; else $("t-cartao").hidden = true;
  aba("pix");
}
async function gerarPix() {
  if (pixPedido) return; pixPedido = true;
  try {
    const x = (await fn("pagarPix")({ pedido: p, chave: k })).data;
    if (x.status === "paid") return checar();
    $("qrpix").innerHTML = x.qr ? `<img alt="QR Code do Pix" src="data:image/png;base64,${x.qr}">` : "";
    if (!x.qr) $("qrpix").hidden = true;
    $("cola").textContent = x.copiaecola; $("cola").hidden = false;
    $("copiar").disabled = false;
    $("copiar").onclick = async () => {
      try { await navigator.clipboard.writeText(x.copiaecola); $("copiar").textContent = "Código copiado ✓ Agora pague no seu banco"; }
      catch (e) { $("copiar").textContent = "Toque e segure o código acima para copiar"; }
    };
    // Gera um novo quando o Pix vencer
    const falta = x.expira - Date.now() - 60000;
    if (falta > 0) setTimeout(() => { pixPedido = false; if (!$("p-pix").hidden && !$("pagamento").hidden) gerarPix(); }, falta);
  } catch (e) {
    pixPedido = false;
    $("qrpix").innerHTML = `<p style="font-size:14px;color:var(--muted);text-align:center;padding:10px">Não deu para gerar o Pix agora. Toque em <strong>Cartão</strong> ou recarregue a página.</p>`;
  }
}
$("t-pix").onclick = () => aba("pix");
$("t-cartao").onclick = () => aba("cartao");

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
