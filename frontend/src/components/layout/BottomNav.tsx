import { Link, useLocation } from "react-router-dom";
import { Trophy, User, Activity } from "lucide-react";

export function BottomNav() {
  const location = useLocation();

  const items = [
    {
      to: "/",
      label: "Matches",
      icon: Activity,
      active: location.pathname === "/" || location.pathname.startsWith("/matches"),
    },
    {
      to: "/leaderboard",
      label: "Leaderboard",
      icon: Trophy,
      active: location.pathname.startsWith("/leaderboard"),
    },
    {
      to: "/profile",
      label: "Profile",
      icon: User,
      active: location.pathname.startsWith("/profile"),
    },
  ];

  return (
    <nav
      className="fixed right-0 bottom-0 left-0 z-30 border-t border-line bg-card md:hidden"
      aria-label="Mobile navigation"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-3">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex flex-col items-center justify-center gap-1 text-xs font-medium ${
                item.active ? "text-primary" : "text-neutral-500"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
