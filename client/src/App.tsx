import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { RouteSeo } from "./components/RouteSeo";
import { ConfirmProvider } from "./components/ui/confirm-dialog";
import { ThemeProvider } from "./contexts/ThemeContext";

const Home = lazy(() => import("./pages/Home").then(module => ({ default: module.default })));
const LoginPage = lazy(() => import("./pages/Home").then(module => ({ default: module.LoginPage })));
const PresellEditor = lazy(() => import("./pages/PresellEditor").then(module => ({ default: module.default })));
const StandalonePreview = lazy(() => import("./pages/PresellEditor").then(module => ({ default: module.StandalonePreview })));
const NotFound = lazy(() => import("@/pages/NotFound").then(module => ({ default: module.default })));

function Router() {
  return <Suspense fallback={<main className="login-shell route-loading" aria-live="polite"><div className="loading-card"><span className="loading-spinner" />Carregando a página…</div></main>}>
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/configuracoes" component={Home} />
      <Route path="/login" component={LoginPage} />
      <Route path="/editor/:pageId" component={PresellEditor} />
      <Route path="/preview" component={StandalonePreview} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  </Suspense>;
}

function App() {
  const [pathname] = useLocation();
  return <ErrorBoundary>
    <ThemeProvider defaultTheme="dark">
      <TooltipProvider>
        <ConfirmProvider>
          <Toaster />
          <RouteSeo pathname={pathname} />
          <Router />
        </ConfirmProvider>
      </TooltipProvider>
    </ThemeProvider>
  </ErrorBoundary>;
}

export default App;
