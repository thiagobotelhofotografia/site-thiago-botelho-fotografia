import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js";
import { firebaseConfig, LOJA } from "./config.js";

export const configurado = !String(firebaseConfig.apiKey).startsWith("COLE");
export const app = configurado ? initializeApp(firebaseConfig) : null;
export const auth = app && getAuth(app);
export const db = app && getFirestore(app);
export const storage = app && getStorage(app);
export const fn = name => httpsCallable(getFunctions(app, LOJA.regiao), name);

export const entrar = () => signInWithPopup(auth, new GoogleAuthProvider());
export const sair = () => signOut(auth);
export const aoMudarLogin = cb => auth ? onAuthStateChanged(auth, cb) : cb(null);

export const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const brl = v => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function avisoConfig() {
  if (configurado) return false;
  const d = document.createElement("div");
  d.className = "aviso";
  d.textContent = "Site ainda não configurado: preencha o arquivo js/config.js com os dados do seu projeto Firebase (veja o LEIA-ME).";
  document.body.prepend(d);
  return true;
}

// Login no cabeçalho (botão #login e texto #quem)
export function ligarCabecalho(onUser) {
  const b = document.getElementById("login"), q = document.getElementById("quem");
  aoMudarLogin(u => {
    if (b) b.textContent = u ? "Sair" : "Entrar com Google";
    if (q) { q.textContent = u ? u.email : ""; q.hidden = !u; }
    onUser && onUser(u);
  });
  b && (b.onclick = async () => {
    try { auth.currentUser ? await sair() : await entrar(); } catch (e) { console.warn(e); }
  });
}
