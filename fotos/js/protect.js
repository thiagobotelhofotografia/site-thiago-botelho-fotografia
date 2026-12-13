// Barreiras contra cópia e captura de tela.
// Atenção: nenhum site consegue impedir 100% um print (principalmente no celular).
// A proteção real é a marca d'água gravada na imagem e o original guardado em local privado.
export function proteger() {
  const s = document.createElement("div");
  s.id = "escudo";
  s.innerHTML = "<div><h2>Conteúdo protegido</h2><p>Capturas de tela não são permitidas.<br>Toque ou clique para voltar.</p></div>";
  document.body.append(s);
  const mostrar = () => {
    s.classList.add("on");
    try { navigator.clipboard.writeText("Conteúdo protegido"); } catch (e) {}
  };
  s.onclick = () => s.classList.remove("on");
  document.addEventListener("contextmenu", e => { if (!e.target.closest("input,textarea")) e.preventDefault(); });
  document.addEventListener("dragstart", e => e.preventDefault());
  document.addEventListener("keydown", e => {
    const k = (e.key || "").toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (k === "printscreen" || (mod && (k === "p" || k === "s")) || (e.metaKey && e.shiftKey)) { e.preventDefault(); mostrar(); }
  });
  document.addEventListener("keyup", e => { if (e.key === "PrintScreen") mostrar(); });
  window.addEventListener("blur", () => { if (!document.querySelector(".modal.on")) mostrar(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) mostrar(); });
}
