export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

// Login local do Secret Ly (email + senha, sem Manus). Antes, startLogin()
// abria o portal OAuth do Manus; agora ele só leva para /login, onde o
// formulário de email + senha chama POST /api/auth/login.
// Mantido com o mesmo nome para não quebrar os imports existentes.
export const startLogin = () => {
  window.location.href = "/login";
};
