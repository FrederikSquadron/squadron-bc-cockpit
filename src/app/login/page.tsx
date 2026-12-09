import { Suspense } from "react";
import { sanitizeReturnTo } from "@/server/auth/return-to";

const ERROR_MESSAGES: Record<string, string> = {
  access_denied:
    "Aanmelden is geannuleerd of geweigerd. Probeer opnieuw, of vraag toegang aan een beheerder.",
  flow_expired: "De aanmeldpoging is verlopen of ongeldig. Probeer opnieuw.",
  wrong_tenant:
    "Je kunt alleen aanmelden met een account van Squadron. Kies een ander account en probeer opnieuw.",
  signin_failed:
    "Aanmelden is mislukt. Probeer opnieuw; blijft het probleem bestaan, contacteer dan een beheerder.",
  config:
    "De aanmelding is niet correct geconfigureerd op de server. Controleer de environment variables en de serverlogs.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center px-6">
      <div className="w-full max-w-sm space-y-6 rounded-lg border border-zinc-200 bg-white p-8 shadow-sm">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">Squadron BC-cockpit</h1>
          <p className="text-sm text-zinc-600">Meld je aan met je Squadron-account.</p>
        </div>
        <Suspense fallback={<SignInButton href="/api/auth/login" />}>
          <LoginActions searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function LoginActions({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

  const error = first(params.error);
  const signedOut = first(params.signedOut) === "1";
  const returnTo = sanitizeReturnTo(first(params.returnTo));
  const href =
    returnTo === "/"
      ? "/api/auth/login"
      : `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`;

  return (
    <>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
          {ERROR_MESSAGES[error] ?? ERROR_MESSAGES.signin_failed}
        </p>
      )}
      {!error && signedOut && (
        <p className="rounded-md bg-zinc-100 p-3 text-sm text-zinc-700">Je bent afgemeld.</p>
      )}
      <SignInButton href={href} />
    </>
  );
}

function SignInButton({ href }: { href: string }) {
  return (
    // Plain <a>: this is a route handler that redirects to Microsoft, not a page to prefetch.
    <a
      href={href}
      className="block w-full rounded-md bg-zinc-900 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-zinc-700"
    >
      Aanmelden met Microsoft
    </a>
  );
}
