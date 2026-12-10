// Só estes valores públicos podem chegar ao navegador. Nunca serialize process.env.
// O Secret Ly é independente do Manus: não há portal OAuth nem config Manus.
export function publicPlatformConfig(_env: NodeJS.ProcessEnv = process.env) {
  return {
    projectId: "secretly",
    oauthPortalUrl: "",
    apiUrl: "",
    apiBrowserKey: "",
  };
}

export function publicPlatformScript(env: NodeJS.ProcessEnv = process.env): string {
  const json = JSON.stringify(publicPlatformConfig(env)).replaceAll("<", "\\u003c");
  return `window.__SECRETLY_CONFIG__=${json};`;
}
