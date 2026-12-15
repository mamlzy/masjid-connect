import { Link } from "@tanstack/react-router";
import { BottomNav, BottomNavItem, BottomNavList } from "@workspace/ui/components/bottom-nav";
import { CalendarDays, House, Map, Search, UserRound } from "lucide-react";

const TABS = [
  { to: "/", label: "Beranda", icon: <House /> },
  { to: "/peta", label: "Peta", icon: <Map /> },
  { to: "/cari", label: "Cari", icon: <Search /> },
  { to: "/kajianku", label: "Kajianku", icon: <CalendarDays /> },
  { to: "/profil", label: "Profil", icon: <UserRound /> },
] as const;

export function AppBottomNav() {
  return (
    <BottomNav aria-label="Navigasi utama">
      <BottomNavList>
        {TABS.map((tab) => (
          <BottomNavItem
            key={tab.to}
            icon={tab.icon}
            label={tab.label}
            render={<Link to={tab.to} activeOptions={{ exact: tab.to === "/" }} />}
          />
        ))}
      </BottomNavList>
    </BottomNav>
  );
}
