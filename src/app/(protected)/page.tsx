import { Suspense } from "react";
import { requireUser } from "@/server/auth/session";

export default function HomePage() {
  return (
    <section className="space-y-2">
      <Suspense fallback={<h1 className="text-2xl font-semibold">Welkom</h1>}>
        <Welcome />
      </Suspense>
      <p className="text-zinc-600">
        Je bent aangemeld. Klanten, tenants en omgevingen volgen in de volgende stappen.
      </p>
    </section>
  );
}

async function Welcome() {
  const user = await requireUser();
  return <h1 className="text-2xl font-semibold">Welkom, {user.name}</h1>;
}
