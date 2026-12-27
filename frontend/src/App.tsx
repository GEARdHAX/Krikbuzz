import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Header } from "./components/layout/Header";
import { BottomNav } from "./components/layout/BottomNav";
import { MatchesPage } from "./pages/MatchesPage";
import { MatchCentrePage } from "./pages/MatchCentrePage";
import { LeaderboardPage } from "./pages/LeaderboardPage";
import { AuthPage } from "./pages/AuthPage";
import { AdminPage } from "./pages/AdminPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { Toaster } from "./components/ui/sonner";

export function App() {
  return (
      <BrowserRouter>
        <div className="min-h-screen bg-canvas pb-20 md:pb-8">
          <a
            href="#main-content"
            className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-4 focus-visible:left-4 focus-visible:z-50 focus-visible:rounded-md focus-visible:bg-card focus-visible:px-3 focus-visible:py-2 focus-visible:text-sm focus-visible:font-medium focus-visible:text-ink focus-visible:ring-2 focus-visible:ring-primary"
          >
            Skip to main content
          </a>
          <Header />
          <main id="main-content" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-5">
            <Routes>
              <Route path="/" element={<MatchesPage />} />
              <Route path="/matches/:id" element={<MatchCentrePage />} />
              <Route path="/leaderboard" element={<LeaderboardPage />} />
              <Route path="/profile" element={<AuthPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </main>
          <BottomNav />
          <Toaster />
        </div>
      </BrowserRouter>
  );
}

export default App;
