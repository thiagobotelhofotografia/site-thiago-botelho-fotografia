// ===== CONFIGURAÇÃO DA LOJA =====
// 1) Cole aqui os dados do seu projeto Firebase
//    (Console do Firebase > Configurações do projeto > Seus apps > App da Web).
export const firebaseConfig = {
  apiKey: "AIzaSyCfxWoiqgqYeS5VkkrRZgiO6nY0w0DSvqk",
  authDomain: "thiago-foto.firebaseapp.com",
  projectId: "thiago-foto",
  storageBucket: "thiago-foto.firebasestorage.app",
  messagingSenderId: "646520021937",
  appId: "1:646520021937:web:f66712d46cd7848aa11390"
};

// 2) Dados da loja
export const LOJA = {
  nome: "Thiago Botelho Fotografia",
  marcaDagua: "THIAGO BOTELHO",          // texto repetido na marca d'água
  adminEmail: "thiaggobotelhoo@gmail.com",    // só este e-mail Google pode subir fotos
  regiao: "southamerica-east1",        // região das funções (São Paulo)
  precoPadrao: 19.90,
  limiarRosto: 0.5                     // 0.4 = mais rigoroso, 0.6 = mais tolerante
};
