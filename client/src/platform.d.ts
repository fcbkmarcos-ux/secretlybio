export {};
declare global {
  interface Window {
    __SECRETLY_CONFIG__?: {
      projectId: string; oauthPortalUrl: string; apiUrl: string; apiBrowserKey: string;
    };
  }
}
