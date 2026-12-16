// Gera a versão de amostra: menor e com marca d'água gravada nos pixels.
export function desenharMarca(c, W, H, texto) {
  const k = W / 1200;
  c.save();
  c.fillStyle = "rgba(0,0,0,.18)"; c.fillRect(0, 0, W, H);
  c.translate(W / 2, H / 2); c.rotate(-Math.PI / 7);
  c.textAlign = "center";
  c.font = `800 ${Math.round(44 * k)}px Arial, sans-serif`; c.lineWidth = 3 * k;
  const passoY = 95 * k, passoX = 420 * k, D = Math.hypot(W, H);
  for (let y = -D; y < D; y += passoY) {
    const off = (Math.round(y / passoY) % 2) * passoX / 2;
    for (let x = -D; x < D; x += passoX) {
      c.strokeStyle = "rgba(0,0,0,.45)"; c.strokeText(texto, x + off, y);
      c.fillStyle = "rgba(255,255,255,.55)"; c.fillText(texto, x + off, y);
    }
  }
  c.font = `800 ${Math.round(150 * k)}px Arial, sans-serif`; c.lineWidth = 6 * k;
  c.strokeStyle = "rgba(0,0,0,.5)"; c.strokeText("AMOSTRA", 0, 50 * k);
  c.fillStyle = "rgba(255,255,255,.75)"; c.fillText("AMOSTRA", 0, 50 * k);
  c.restore();
  c.strokeStyle = "rgba(255,255,255,.25)"; c.lineWidth = 2 * k;
  for (let x = -H; x < W; x += 60 * k) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + H * .6, H); c.stroke(); }
}

export function reduzir(img, max) {
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
  cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
  return cv;
}

export function fazerAmostra(img, texto, max = 1200) {   // amostra pequena: difícil de reaproveitar
  const cv = reduzir(img, max);
  desenharMarca(cv.getContext("2d"), cv.width, cv.height, texto);
  return new Promise(r => cv.toBlob(r, "image/jpeg", 0.82));
}
