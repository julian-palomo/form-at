import { cn } from "@form-at/ui";
import { Link, useRouterState } from "@tanstack/react-router";
import type { AccessRole } from "~/utils/accessRole";
import { type Section, activeSection, sectionsFor } from "~/utils/sections";

function SidebarLink({ section, isActive }: { section: Section; isActive: boolean }) {
  return (
    <Link
      to={section.to}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "block rounded-card px-3 py-2 text-sm",
        isActive ? "bg-white/5 text-white" : "text-grey/70 hover:text-white",
      )}
    >
      {section.label}
    </Link>
  );
}

// The sidebar: the shell's nav from `sm` up. A phone gets PhoneNav instead.
// The door sits under a divider, apart from the sections about the numbers.
export function AdminNav({ viewerRole }: { viewerRole: AccessRole }) {
  const { location } = useRouterState();
  const active = activeSection(location.pathname);
  const sections = sectionsFor(viewerRole);
  const main = sections.filter((section) => section.group === "main");
  const door = sections.filter((section) => section.group === "door");
  const viewerLine = viewerRole === "admin" ? "team · full access" : "door only";

  return (
    <aside className="hidden sm:flex sticky top-0 h-dvh w-[var(--admin-side)] shrink-0 flex-col gap-1 border-r border-grey/10 px-3 py-5 font-sans">
      <span className="px-3 pb-4 font-display text-xl lowercase text-gold">form:at admin</span>
      <nav aria-label="sections" className="flex flex-col gap-1">
        {main.map((section) => (
          <SidebarLink key={section.to} section={section} isActive={section === active} />
        ))}
        {main.length > 0 && <div className="mx-2 my-2 h-px bg-grey/10" />}
        {door.map((section) => (
          <SidebarLink key={section.to} section={section} isActive={section === active} />
        ))}
      </nav>
      <p className="mt-auto px-3 text-xs text-grey/50">{viewerLine}</p>
    </aside>
  );
}
