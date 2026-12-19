import Link from "next/link";
import { headers } from "next/headers";

export const metadata = {
  title: "Use Fantasy Survivors in ChatGPT or Claude",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="headline text-ink">{title}</h2>
      <div className="text-ink-80 space-y-2 text-sm leading-relaxed">{children}</div>
    </section>
  );
}

// WEB-28: how to add the hosted connector (/api/mcp) to an AI chat on the web.
export default async function ConnectPage() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "fantasy-league-history-sable.vercel.app";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const url = `${proto}://${host}/api/mcp`;
  return (
    <main className="flex-1 bg-white">
      <div className="max-w-2xl mx-auto p-6 py-12 space-y-8">
        <header>
          <h1 className="title-1 text-ink">Use Fantasy Survivors in your AI chat</h1>
          <p className="mt-2 text-sm text-ink-48">
            Matchup, team check, pickups, trades and season outlook for your Yahoo basketball leagues, in ChatGPT or Claude on the web.
          </p>
        </header>

        <Section title="Connector URL">
          <p>
            <code className="break-all rounded bg-gray-100 px-2 py-1">{url}</code>
          </p>
        </Section>

        <Section title="Claude (claude.ai)">
          <ol className="list-decimal list-inside space-y-1">
            <li>Open Settings, then Connectors, and choose Add custom connector.</li>
            <li>Paste the connector URL above and add it.</li>
            <li>Choose Connect, sign in to Yahoo and approve read-only Fantasy Sports access.</li>
          </ol>
        </Section>

        <Section title="ChatGPT">
          <ol className="list-decimal list-inside space-y-1">
            <li>Go to chatgpt.com/plugins, choose the plus button, then Add custom MCP server.</li>
            <li>Give it a name, paste the connector URL above under Connection, and pick OAuth for sign-in.</li>
            <li>Read the warning, choose I understand and want to continue, then Create as a plugin.</li>
            <li>Install the new plugin, then sign in to Yahoo and approve read-only Fantasy Sports access.</li>
          </ol>
          <p>
            On a work or school workspace, an admin may have to allow custom MCP servers first. If you don&apos;t see Add custom MCP
            server, your plan or workspace may not offer it yet.
          </p>
        </Section>

        <Section title="Claude Code (plugin)">
          <p>Already use Claude Code? Install the plugin instead of the connector:</p>
          <p>
            <code className="break-all rounded bg-gray-100 px-2 py-1">/plugin marketplace add danielshenmuan/fantasy-basketball-analyst</code>
          </p>
          <p>
            <code className="break-all rounded bg-gray-100 px-2 py-1">/plugin install fantasy-basketball-analyst</code>
          </p>
          <p>Then ask &ldquo;set up my league&rdquo; and follow the Yahoo link. The plugin needs Node installed on your computer.</p>
        </Section>

        <Section title="Then ask">
          <ul className="list-disc list-inside space-y-1">
            <li>&ldquo;How is my matchup looking this week?&rdquo;</li>
            <li>&ldquo;Who should I pick up?&rdquo;</li>
            <li>&ldquo;Is this trade good for me?&rdquo;</li>
          </ul>
        </Section>

        <Section title="What this site keeps">
          <p>
            Nothing. Your Yahoo sign-in is sealed inside the token your AI chat holds, so only this site can read it, and it is
            opened only for the request you make. No league data, rosters or tokens are stored or logged here. Remove the connector
            in your AI chat, or remove the app&apos;s access in your Yahoo account settings, to disconnect. See the{" "}
            <Link href="/privacy" className="text-primary">privacy policy</Link>.
          </p>
        </Section>
      </div>
    </main>
  );
}
