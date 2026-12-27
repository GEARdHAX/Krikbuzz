import { Link, useLocation } from "react-router-dom";
import { useAuthStore } from "../../stores/authStore";
import { Avatar, AvatarFallback } from "../ui/avatar";

const NAV_LINKS = [
  { to: "/", label: "Matches" },
  { to: "/leaderboard", label: "Leaderboard" },
];

// Two-letter initials for the avatar, for example "Asha Rao" -> "AR".
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.charAt(0) ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : "";
  return (first + last).toUpperCase();
}

export function Header() {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);

  function isActive(to: string): boolean {
    if (to === "/") {
      return location.pathname === "/" || location.pathname.startsWith("/matches");
    }
    return location.pathname.startsWith(to);
  }

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-card/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <Link to="/" className="flex items-center gap-2 font-semibold text-ink">
          <img
            src="/logo.png"
            alt="Krikbuzz Live"
            width={28}
            height={28}
            className="h-7 w-7 shrink-0 rounded-md object-contain"
          />
          <span className="text-[15px] tracking-tight">Krikbuzz Live</span>
        </Link>

        <nav className="hidden items-center gap-6 md:flex" aria-label="Primary navigation">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className={`text-sm font-medium transition-colors ${
                isActive(link.to) ? "text-primary" : "text-neutral-600 hover:text-ink"
              }`}
            >
              {link.label}
            </Link>
          ))}

          {user?.role === "ADMIN" && (
            <Link
              to="/admin"
              className={`text-sm font-medium transition-colors ${
                isActive("/admin") ? "text-primary" : "text-neutral-600 hover:text-ink"
              }`}
            >
              Admin
            </Link>
          )}

          {user ? (
            <Link
              to="/profile"
              className="inline-flex items-center gap-2 rounded-md px-2 py-1 text-sm font-medium text-ink hover:bg-muted"
            >
              <Avatar className="h-7 w-7">
                <AvatarFallback className="bg-primary text-xs font-semibold text-canvas">
                  {initialsOf(user.name)}
                </AvatarFallback>
              </Avatar>
              <span>{user.name}</span>
            </Link>
          ) : (
            <Link
              to="/profile"
              className={`text-sm font-medium transition-colors ${
                location.pathname === "/profile" ? "text-primary" : "text-neutral-600 hover:text-ink"
              }`}
            >
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
