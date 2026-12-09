import { AlertCircle, Home } from "lucide-react";
import { useLocation } from "wouter";

// Render for unknown routes and for items the server confirmed missing (e.g. `/page/:id`).
// Client-side navigation only: a full-page reload would lose app state and
// re-request the document. The hosting already answers unknown paths with
// HTTP 404 while serving the app, so no redirect to /404 is needed here.
export default function NotFound() {
  const [, setLocation] = useLocation();

  return (
    <div className="login-shell">
      <section className="login-card" aria-labelledby="not-found-heading" style={{ textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 20 }}>
          <div style={{ position: "relative" }}>
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "#3f1d2b",
                borderRadius: "50%",
                animation: "secretly-pulse 1.6s ease infinite",
              }}
            />
            <AlertCircle style={{ position: "relative", height: 56, width: 56, color: "#ff919c" }} />
          </div>
        </div>

        <h1 id="not-found-heading" style={{ margin: 0, font: "750 36px Manrope, sans-serif", color: "#f3eff6" }}>404</h1>

        <h2 style={{ margin: "10px 0 0", fontSize: 18, fontWeight: 600, color: "#e9e5ee" }}>
          Página não encontrada
        </h2>

        <p style={{ color: "#a9a2af", margin: "12px 0 24px", lineHeight: 1.6, fontSize: 12 }}>
          A página que você está procurando não existe ou foi movida.
          <br />
          Ela pode ter sido removida ou o endereço mudou.
        </p>

        <div
          id="not-found-button-group"
          style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "center" }}
        >
          <button type="button" className="login-primary" style={{ width: "auto", padding: "0 24px" }} onClick={() => setLocation("/")}>
            <Home style={{ width: 16, height: 16, marginRight: 8 }} />
            Voltar ao início
          </button>
        </div>
      </section>
    </div>
  );
}
