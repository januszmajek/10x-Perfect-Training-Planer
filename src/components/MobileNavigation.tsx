import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { UserRound } from "lucide-react";
import { LocaleProvider } from "@/components/i18n";
import type { Locale } from "@/lib/i18n/locale";
import { navigationMessages } from "@/lib/i18n/messages/navigation";

interface NavigationItem {
  href: string;
  label: string;
}

interface Props {
  currentPath: string;
  navigation: NavigationItem[];
  locale: Locale;
}

function isActivePath(href: string, currentPath: string): boolean {
  if (href === "/workouts/new") {
    return currentPath === "/workouts/new" || currentPath === "/workouts/edit";
  }

  return currentPath === href || currentPath.startsWith(`${href}/`);
}

function subscribeToPortalTarget() {
  return () => undefined;
}

function getPortalTarget() {
  return document.body;
}

function getServerPortalTarget() {
  return null;
}

export default function MobileNavigation({ currentPath, navigation, locale }: Props) {
  const text = navigationMessages[locale];
  const [isOpen, setIsOpen] = useState(false);
  const portalTarget = useSyncExternalStore(subscribeToPortalTarget, getPortalTarget, getServerPortalTarget);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const firstNavigationLinkRef = useRef<HTMLAnchorElement>(null);

  function closeMenu(returnFocus = false) {
    setIsOpen(false);

    if (returnFocus) {
      menuButtonRef.current?.focus();
    }
  }

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenu(true);
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    firstNavigationLinkRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    const closeAtDesktopBreakpoint = () => {
      if (window.matchMedia("(min-width: 640px)").matches) setIsOpen(false);
    };

    window.addEventListener("resize", closeAtDesktopBreakpoint);
    closeAtDesktopBreakpoint();
    return () => {
      window.removeEventListener("resize", closeAtDesktopBreakpoint);
    };
  }, []);

  return (
    <LocaleProvider locale={locale}>
      <div className="sm:hidden">
        <button
          ref={menuButtonRef}
          type="button"
          aria-controls="mobile-navigation-drawer"
          aria-expanded={isOpen}
          aria-label={isOpen ? text.closeMenu : text.openMenu}
          onClick={() => {
            if (isOpen) {
              closeMenu(true);
            } else {
              setIsOpen(true);
            }
          }}
          className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-ring inline-flex size-11 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {isOpen ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="size-5"
            >
              <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
            </svg>
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="size-5"
            >
              <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
            </svg>
          )}
        </button>

        {portalTarget &&
          createPortal(
            <div
              aria-hidden={!isOpen}
              inert={!isOpen}
              className={`fixed inset-0 z-[100] transition-opacity duration-300 motion-reduce:transition-none ${
                isOpen ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
            >
              <button
                type="button"
                aria-label={text.closeMenu}
                onClick={() => {
                  closeMenu(true);
                }}
                className="bg-scrim absolute inset-0 w-full"
              />
              <aside
                id="mobile-navigation-drawer"
                role="dialog"
                aria-modal="true"
                aria-label={text.privateWorkspaceNavigation}
                className={`bg-popover fixed top-0 left-0 z-10 flex h-dvh w-[min(20rem,calc(100vw-2rem))] flex-col p-4 transition-transform duration-300 ease-out motion-reduce:transition-none ${
                  isOpen ? "translate-x-0" : "-translate-x-full"
                }`}
              >
                <nav className="flex flex-col gap-1" aria-label={text.privateWorkspace}>
                  {navigation.map(({ href, label }, index) => (
                    <a
                      key={href}
                      ref={index === 0 ? firstNavigationLinkRef : undefined}
                      href={href}
                      aria-current={isActivePath(href, currentPath) ? "page" : undefined}
                      onClick={() => {
                        closeMenu();
                      }}
                      className={`focus-visible:outline-ring rounded-lg px-4 py-3 text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                        isActivePath(href, currentPath)
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      }`}
                    >
                      {label}
                    </a>
                  ))}
                </nav>

                <div className="border-border mt-auto border-t pt-4">
                  <a
                    href="/account"
                    onClick={() => {
                      closeMenu();
                    }}
                    className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-ring flex items-center gap-3 rounded-lg px-4 py-3 text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <span className="bg-primary/12 text-primary inline-flex size-8 items-center justify-center rounded-full">
                      <UserRound aria-hidden="true" className="size-4" />
                    </span>
                    {text.account}
                  </a>
                </div>
              </aside>
            </div>,
            portalTarget,
          )}
      </div>
    </LocaleProvider>
  );
}
