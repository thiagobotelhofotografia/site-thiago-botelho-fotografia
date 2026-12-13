import { db, storage, avisoConfig, ligarCabecalho, esc, brl } from "./firebase.js";
import { collection, doc, setDoc, getDocs, deleteDoc, query, orderBy, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { LOJA } from "./config.js";
import { fazerAmostra } from "./watermark.js";
import { assinaturas, arquivoParaImagem, carregarRosto } from "./face.js";

const $ = id => document.getElementById(id);
$("preco").value = LOJA.precoPadrao.toFixed(2);
$("arquivos").onchange = () => $("subir").disabled = !$("arquivos").files.length;

function linha(nome) {
  const d = document.createElement("div");
  d.innerHTML = `<span>${esc(nome)}</span><b>na fila</b>`;
  $("prog").append(d);
  return t => d.querySelector("b").textContent = t;
}

$("subir").onclick = async () => {
  const evento = $("evento").value.trim(), preco = Math.round(Number($("preco").value) * 100) / 100;
  if (!evento || !(preco >= 1)) { alertar("Preencha o evento e um preço válido."); return; }
  const arquivos = [...$("arquivos").files];
  $("subir").disabled = true; $("prog").innerHTML = "";
  const marcas = arquivos.map(f => linha(f.name));
  await carregarRosto();
  for (let i = 0; i < arquivos.length; i++) {
    const f = arquivos[i], marca = marcas[i];
    try {
      marca("lendo rostos…");
      const img = await arquivoParaImagem(f);
      const faces = (await assinaturas(img)).map(d => ({ d }));
      marca("criando amostra…");
      const amostra = await fazerAmostra(img, LOJA.marcaDagua);
      const id = doc(collection(db, "photos")).id;
      const ext = (f.name.split(".").pop() || "jpg").toLowerCase();
      marca("enviando…");
      await uploadBytes(ref(storage, `originals/${id}.${ext}`), f, { contentType: f.type });
      const pr = ref(storage, `previews/${id}.jpg`);
      await uploadBytes(pr, amostra, { contentType: "image/jpeg", cacheControl: "public,max-age=31536000" });
      await setDoc(doc(db, "photos", id), {
        title: f.name.replace(/\.[^.]+$/, ""), event: evento, price: preco,
        previewUrl: await getDownloadURL(pr), originalPath: `originals/${id}.${ext}`,
        width: img.width, height: img.height, faces, createdAt: serverTimestamp()
      });
      marca(`pronta · ${faces.length} rosto(s)`);
    } catch (e) { console.error(e); marca("erro: " + (e.code || e.message)); }
  }
  $("arquivos").value = ""; listar();
};

function alertar(t) { const p = document.createElement("div"); p.className = "erro"; p.textContent = t; $("prog").prepend(p); }

async function listar() {
  const s = await getDocs(query(collection(db, "photos"), orderBy("createdAt", "desc")));
  $("grid").innerHTML = s.docs.map(d => { const p = d.data(); return `<div class="ph">
    <img src="${esc(p.previewUrl)}" alt="" loading="lazy">
    <div class="info"><div>${esc(p.title)}<small>${esc(p.event)} · ${brl(p.price)} · ${(p.faces || []).length} rosto(s)</small></div>
    <button class="borda" data-x="${esc(d.id)}" data-o="${esc(p.originalPath)}">Apagar</button></div></div>`; }).join("") || '<p class="nota">Nenhuma foto ainda.</p>';
}
$("grid").addEventListener("click", async e => {
  const b = e.target.closest("[data-x]"); if (!b) return;
  if (b.dataset.ok !== "1") { b.dataset.ok = "1"; b.textContent = "Confirmar?"; return; }
  b.disabled = true;
  await Promise.allSettled([deleteObject(ref(storage, b.dataset.o)), deleteObject(ref(storage, `previews/${b.dataset.x}.jpg`))]);
  await deleteDoc(doc(db, "photos", b.dataset.x));
  listar();
});

if (!avisoConfig()) {
  ligarCabecalho(u => {
    const ok = u && u.email === LOJA.adminEmail;
    $("painel").hidden = $("lista").hidden = !ok;
    $("negado").hidden = !u || ok;
    if (ok) listar();
  });
}
