import type { Metadata } from "next";

/**
 * /shipped/[id] - Public shareable page for a deployment
 *
 * This is the page people see when someone shares their "I shipped" link.
 * It shows the project name, live URL, and what services were configured.
 *
 * For the demo, we'll use query params to pass data (no DB needed yet).
 * URL format: /shipped/[id]?name=my-app&url=https://...&services=supabase,stripe
 */

interface ShippedPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    name?: string;
    url?: string;
    services?: string;
    envCount?: string;
  }>;
}

export async function generateMetadata({
  searchParams,
}: ShippedPageProps): Promise<Metadata> {
  const sp = await searchParams;
  const name = sp.name || "a project";
  const services = sp.services?.split(",").filter(Boolean) || [];

  const title = `${name} — Shipped with Forge`;
  const description = `${name} was deployed with automatic ${services.join(", ")} configuration. No .env files needed.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function ShippedPage({ searchParams }: ShippedPageProps) {
  const sp = await searchParams;
  const name = sp.name || "Unknown Project";
  const url = sp.url || "#";
  const services = sp.services?.split(",").filter(Boolean) || [];
  const envCount = sp.envCount || "0";

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md space-y-8 text-center">
        {/* Forge logo */}
        <div className="flex items-center justify-center gap-2">
          <div className="w-8 h-8 bg-accent rounded-lg flex items-center justify-center font-bold text-black text-sm">
            F
          </div>
          <span className="font-semibold text-lg text-muted">Forge</span>
        </div>

        {/* Ship card */}
        <div className="bg-surface border border-border rounded-xl p-8 space-y-6">
          <div className="space-y-2">
            <div className="text-5xl">&#x2713;</div>
            <h1 className="text-2xl font-bold">{name}</h1>
            <p className="text-muted">shipped to production</p>
          </div>

          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="block font-mono text-sm text-accent hover:text-accent-hover break-all"
          >
            {url}
          </a>

          {services.length > 0 && (
            <div className="flex gap-2 justify-center flex-wrap">
              {services.map((svc) => (
                <span
                  key={svc}
                  className="text-xs px-3 py-1 bg-success/20 text-success rounded-full capitalize"
                >
                  {svc}
                </span>
              ))}
              {parseInt(envCount) > 0 && (
                <span className="text-xs px-3 py-1 bg-accent/20 text-accent rounded-full">
                  {envCount} env vars auto-configured
                </span>
              )}
            </div>
          )}

          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full py-3 bg-accent hover:bg-accent-hover text-black font-bold rounded-lg text-center transition-colors"
          >
            Visit Site
          </a>
        </div>

        {/* CTA */}
        <div className="space-y-2">
          <p className="text-sm text-muted">
            Deploy your own project in 90 seconds.
          </p>
          <a
            href="/"
            className="inline-block px-6 py-2 border border-border hover:border-accent/50 rounded-lg text-sm font-medium transition-colors"
          >
            Try Forge
          </a>
        </div>
      </div>
    </main>
  );
}
