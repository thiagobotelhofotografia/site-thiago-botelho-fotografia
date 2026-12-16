import { db, fn, avisoConfig, ligarCabecalho, esc } from "./firebase.js";
import { doc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = id => document.getElementById(id);
const pedido = new URLSearchParams(location.search).get("pedido");
let parar = null, lista = [];

async function carregar(u) {
  const r = await fn("minhasFotos")({});
  lista = r.data.fotos;
  $("titulo").textContent = lista.length ? "Suas fotos estão liberadas" : "Minhas fotos";
  $("titulo").style.color = lista.length ? "var(--ok)" : "";
  $("sub").textContent = lista.length
    ? "Fotos em alta resolução, sem marca d'água. Toque em \"Baixar\" em cada uma, ou em \"Baixar todas\" para baixar todas, cada uma em seu próprio arquivo."
    : "Você ainda não tem fotos compradas com esta conta.";
  $("email").hidden = !lista.length;
  $("email").textContent = `Também enviamos os links de cada foto para ${u.email}. Os links do e-mail valem por 7 dias; aqui na página você pode baixar sempre que entrar.`;
  $("zip").hidden = lista.length < 2;
  $("grid").innerHTML = lista.map(f => `<div class="ph">
    <img src="${esc(f.url)}" alt="${esc(f.title)}" loading="lazy">
    <div class="info"><div>${esc(f.title)}<small>${esc(f.event || "")}</small></div>
    <a class="btn verde" href="${esc(f.download)}">Baixar</a></div></div>`).join("");
}

function esperarPagamento(u) {
  $("titulo").textContent = "Confirmando seu pagamento…";
  $("sub").textContent = "Assim que o Mercado Pago confirmar, suas fotos aparecem aqui sozinhas. No Pix isso leva poucos segundos.";
  const tim = setInterval(() => fn("conferirPedido")({ pedido }).catch(() => {}), 8000);
  const pararSnap = onSnapshot(doc(db, "orders", pedido), s => {
    const st = s.data()?.status;
    if (st === "paid") { parar(); carregar(u); history.replaceState(null, "", "minhas-fotos.html"); }
    else if (st === "rejected") { parar(); $("titulo").textContent = "Pagamento não aprovado"; $("sub").textContent = "Nada foi cobrado. Volte à galeria e tente de novo."; }
  }, () => carregar(u));
  parar = () => { pararSnap(); clearInterval(tim); };
}

// Baixa todas as fotos separadas, uma de cada vez (sem .zip).
// O link assinado já força o download (Content-Disposition: attachment).
$("zip").onclick = async () => {
  const b = $("zip"); b.disabled = true;
  for (let i = 0; i < lista.length; i++) {
    $("status").textContent = `Baixando ${i + 1} de ${lista.length}: ${lista[i].fileName}`;
    const f = document.createElement("iframe");
    f.style.display = "none"; f.src = lista[i].download;
    document.body.append(f);
    setTimeout(() => f.remove(), 60000);
    await new Promise(r => setTimeout(r, 1200));
  }
  $("status").textContent = "Pronto! Se o navegador perguntar, permita baixar vários arquivos. As fotos ficam na sua pasta de Downloads.";
  b.disabled = false;
};

if (!avisoConfig()) {
  ligarCabecalho(u => {
    parar && parar(); $("grid").innerHTML = "";
    if (!u) { $("titulo").textContent = "Minhas fotos"; $("sub").textContent = "Entre com a mesma conta Google que usou na compra para ver e baixar suas fotos."; $("zip").hidden = $("email").hidden = true; return; }
    pedido ? esperarPagamento(u) : carregar(u).catch(e => $("status").textContent = e.message);
  });
}
