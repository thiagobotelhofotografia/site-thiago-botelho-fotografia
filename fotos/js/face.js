// Reconhecimento facial gratuito com face-api.js (roda no navegador).
// A selfie do cliente NÃO é enviada para lugar nenhum: é analisada no próprio aparelho.
import { reduzir } from "./watermark.js";
const VER = "1.7.15";
const BASE = `https://cdn.jsdelivr.net/npm/@vladmandic/face-api@${VER}`;
let pronto;

function carregarScript(src) {
  return new Promise((ok, erro) => {
    const s = document.createElement("script");
    s.src = src; s.onload = ok; s.onerror = () => erro(new Error("Não foi possível carregar o reconhecimento facial."));
    document.head.append(s);
  });
}

export function carregarRosto() {
  pronto ||= (async () => {
    await carregarScript(`${BASE}/dist/face-api.js`);
    const f = window.faceapi, M = `${BASE}/model/`;
    await f.nets.ssdMobilenetv1.loadFromUri(M);
    await f.nets.faceLandmark68Net.loadFromUri(M);
    await f.nets.faceRecognitionNet.loadFromUri(M);
    return f;
  })();
  return pronto;
}

// Devolve uma lista de "assinaturas" (128 números) — uma para cada rosto da imagem.
export async function assinaturas(img) {
  const f = await carregarRosto();
  const cv = reduzir(img, 1024);
  const r = await f.detectAllFaces(cv, new f.SsdMobilenetv1Options({ minConfidence: 0.5 }))
    .withFaceLandmarks().withFaceDescriptors();
  return r.map(x => Array.from(x.descriptor, v => Math.round(v * 1e4) / 1e4));
}

export const distancia = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0));

export function buscar(selfie, fotos, limiar) {
  return fotos
    .map(p => ({ p, d: Math.min(...(p.faces || []).map(f => distancia(f.d, selfie)), 9) }))
    .filter(x => x.d < limiar)
    .sort((a, b) => a.d - b.d)
    .map(x => x.p);
}

export function arquivoParaImagem(file) {
  return createImageBitmap(file, { imageOrientation: "from-image" });
}
