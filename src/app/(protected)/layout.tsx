import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/session";
import { NavLink } from "./nav-link";

export default function ProtectedLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-6">
            <Link href="/klanten" className="font-semibold">
              Squadron BC-cockpit
            </Link>
            <nav className="flex gap-1" aria-label="Hoofdnavigatie">
              {/* The active state reads the URL, so it streams in; the fallback is unhighlighted. */}
              <Suspense fallback={<NavLinks />}>
                <NavLinks withActiveState />
              </Suspense>
            </nav>
          </div>
          <Suspense fallback={<span className="text-sm text-zinc-400">…</span>}>
            <UserMenu />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
    </>
  );
}

const NAV_ITEMS = [
  { href: "/klanten", label: "Klanten" },
  { href: "/omgevingen", label: "Omgevingen" },
  { href: "/add-ons", label: "Add-ons" },
  { href: "/acties", label: "Acties" },
];

function NavLinks({ withActiveState = false }: { withActiveState?: boolean }) {
  return NAV_ITEMS.map((item) =>
    withActiveState ? (
      <NavLink key={item.href} href={item.href}>
        {item.label}
      </NavLink>
    ) : (
      <Link
        key={item.href}
        href={item.href}
        className="rounded-md px-3 py-1.5 text-sm text-zinc-600 hover:text-zinc-900"
      >
        {item.label}
      </Link>
    ),
  );
}

async function UserMenu() {
  const user = await requireUser();
  return (
    <div className="flex items-center gap-4 text-sm">
      <span className="text-zinc-600" title={user.email}>
        {user.name}
      </span>
      <form action="/api/auth/logout" method="post">
        <button
          type="submit"
          className="rounded-md border border-zinc-300 px-3 py-1.5 hover:bg-zinc-100"
        >
          Afmelden
        </button>
      </form>
    </div>
  );
}
