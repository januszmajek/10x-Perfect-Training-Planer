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
          ? "group text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-ring relative inline-flex size-11 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
          : "text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-ring flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
      }
    >
      <span className="bg-primary/12 text-primary inline-flex size-8 items-center justify-center rounded-full">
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
            ? `group focus-visible:outline-ring relative inline-flex size-11 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`
            : `focus-visible:outline-ring flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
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
        className="border-border bg-background sticky top-0 hidden h-dvh w-64 shrink-0 self-start overflow-hidden border-r px-4 py-5 xl:flex"
        style={{
          flexDirection: "column",
        }}
      >
        <a
          href={landingPath(locale)}
          className="text-foreground focus-visible:outline-ring mt-8 block w-full rounded-sm pr-2 pl-3 text-left text-lg font-semibold tracking-tight whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          Perfect Training Planner
        </a>

        <nav className="mt-8 flex flex-col gap-1" aria-label={text.privateWorkspace}>
          {primaryLinks(text, currentPath, false)}
        </nav>

        <div className="border-border mt-auto border-t pt-4">{accountLink(text, false)}</div>
      </aside>

      {/* Compact tablet sidebar */}
      <aside
        className="border-border bg-background sticky top-0 hidden h-dvh w-20 shrink-0 self-start overflow-hidden border-r px-3 py-5 sm:flex xl:hidden"
        style={{
          flexDirection: "column",
        }}
      >
        <span className="pt-6 pl-1">
          <a
            href={landingPath(locale)}
            aria-label="Perfect Training Planner"
            className="bg-primary/12 text-primary focus-visible:outline-ring inline-flex size-11 items-center justify-center self-center rounded-xl text-xs font-extrabold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            PTP
          </a>
        </span>

        <nav className="mt-8 flex flex-col items-center gap-2" aria-label={text.privateWorkspace}>
          {primaryLinks(text, currentPath, true)}
        </nav>

        <div className="border-border mt-auto flex justify-center border-t pt-4">{accountLink(text, true)}</div>
      </aside>
    </>
  );
}
