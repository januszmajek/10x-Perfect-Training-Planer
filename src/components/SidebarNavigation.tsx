import type { ComponentType, SVGProps } from "react";
import { Dumbbell, History, LayoutDashboard, UserRound } from "lucide-react";
import { landingPath, type Locale } from "@/lib/i18n/locale";
import { navigationMessages } from "@/lib/i18n/messages/navigation";
import type { NavigationMessages } from "@/lib/i18n/messages/en/navigation";

interface NavigationItem {
  href: string;
  label: "dashboard" | "workout" | "history";
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

interface Props {
  currentPath: string;
  locale: Locale;
}

const navigation: NavigationItem[] = [
  {
    href: "/dashboard",
    label: "dashboard",
    Icon: LayoutDashboard,
  },
  {
    href: "/workouts/new",
    label: "workout",
    Icon: Dumbbell,
  },
  {
    href: "/history",
    label: "history",
    Icon: History,
  },
];

function isActivePath(href: string, currentPath: string): boolean {
  if (href === "/workouts/new") {
    return currentPath === "/workouts/new" || currentPath === "/workouts/edit";
  }

  return currentPath === href || currentPath.startsWith(`${href}/`);
}

function accountLink(text: NavigationMessages, compact: boolean) {
  return (
    <a
      href="/account"
      aria-label={compact ? text.account : undefined}
      className={
        compact
          ? "group relative inline-flex size-11 items-center justify-center rounded-xl text-blue-100/75 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300"
          : "flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-blue-100/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300"
      }
    >
      <span className="inline-flex size-8 items-center justify-center rounded-full bg-purple-500/25 text-purple-100">
        <UserRound aria-hidden="true" className="size-4" />
      </span>

      {!compact && <span>{text.account}</span>}
    </a>
  );
}

function primaryLinks(text: NavigationMessages, currentPath: string, compact: boolean) {
  return navigation.map(({ href, label, Icon }) => {
    const active = isActivePath(href, currentPath);

    return (
      <a
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        aria-label={compact ? text[label] : undefined}
        className={
          compact
            ? `group relative inline-flex size-11 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300 ${
                active ? "bg-purple-500/20 text-purple-100" : "text-blue-100/75 hover:bg-white/10 hover:text-white"
              }`
            : `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300 ${
                active ? "bg-purple-500/20 text-purple-100" : "text-blue-100/75 hover:bg-white/10 hover:text-white"
              }`
        }
      >
        <Icon aria-hidden="true" className="size-5" />

        {!compact && <span>{text[label]}</span>}
      </a>
    );
  });
}

export default function SidebarNavigation({ currentPath, locale }: Props) {
  const text = navigationMessages[locale];

  return (
    <>
      {/* Expanded desktop sidebar */}
      <aside
        className="sticky top-0 hidden h-dvh w-64 shrink-0 self-start overflow-hidden border-r border-white/10 bg-slate-950/70 px-4 py-5 backdrop-blur-xl xl:flex"
        style={{
          flexDirection: "column",
        }}
      >
        <a
          href={landingPath(locale)}
          className="mt-8 block w-full rounded-sm pr-2 pl-3 text-left text-lg font-semibold tracking-tight whitespace-nowrap text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-purple-300"
        >
          Perfect Training Planner
        </a>

        <nav className="mt-8 flex flex-col gap-1" aria-label={text.privateWorkspace}>
          {primaryLinks(text, currentPath, false)}
        </nav>

        <div className="mt-auto border-t border-white/10 pt-4">{accountLink(text, false)}</div>
      </aside>

      {/* Compact tablet sidebar */}
      <aside
        className="sticky top-0 hidden h-dvh w-20 shrink-0 self-start overflow-hidden border-r border-white/10 bg-slate-950/70 px-3 py-5 backdrop-blur-xl sm:flex xl:hidden"
        style={{
          flexDirection: "column",
        }}
      >
        <span className="pt-6 pl-1">
          <a
            href={landingPath(locale)}
            aria-label="Perfect Training Planner"
            className="inline-flex size-11 items-center justify-center self-center rounded-xl bg-purple-500/20 text-xs font-extrabold tracking-tight text-purple-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300"
          >
            PTP
          </a>
        </span>

        <nav className="mt-8 flex flex-col items-center gap-2" aria-label={text.privateWorkspace}>
          {primaryLinks(text, currentPath, true)}
        </nav>

        <div className="mt-auto flex justify-center border-t border-white/10 pt-4">{accountLink(text, true)}</div>
      </aside>
    </>
  );
}
