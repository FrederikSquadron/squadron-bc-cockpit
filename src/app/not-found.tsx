import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl space-y-3 px-6 py-16">
      <h1 className="text-2xl font-semibold">Niet gevonden</h1>
      <p className="text-zinc-600">Deze pagina of dit item bestaat niet (meer).</p>
      <Link href="/klanten" className="text-sm font-medium hover:underline">
        Naar de klantenlijst
      </Link>
    </main>
  );
}
