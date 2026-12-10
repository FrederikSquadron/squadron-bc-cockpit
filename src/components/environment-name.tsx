import Link from "next/link";

/** Environment name linking to its detail page, plus a small link that opens it in BC. */
export function EnvironmentName({
  id,
  name,
  bcUrl,
}: {
  id: string;
  name: string;
  bcUrl: string | null;
}) {
  return (
    <span className="inline-flex items-baseline gap-2">
      <Link href={`/omgevingen/${id}`} className="font-medium hover:underline">
        {name}
      </Link>
      {bcUrl && (
        <a
          href={bcUrl}
          target="_blank"
          rel="noreferrer"
          className="text-xs whitespace-nowrap text-zinc-500 hover:text-zinc-900 hover:underline"
          title={`${name} openen in Business Central`}
        >
          BC ↗
        </a>
      )}
    </span>
  );
}
