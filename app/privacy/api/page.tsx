import Link from "next/link";

export const metadata = {
  title: "Privacy Policy — NBA GBQ API & Custom GPT",
};

const API_URL = "https://nba-gbq-api-896368614747.us-central1.run.app";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="headline text-ink">{title}</h2>
      <div className="text-ink-80 space-y-2 text-sm leading-relaxed">{children}</div>
    </section>
  );
}

// Moved from the nba_api repo's GitHub Pages site (docs/privacy.html), effective 2025-10-02.
export default function ApiPrivacyPage() {
  return (
    <main className="flex-1 bg-white">
      <div className="max-w-2xl mx-auto p-6 py-12 space-y-8">
        <div>
          <Link href="/privacy" className="callout text-primary">
            &lsaquo; Privacy
          </Link>
        </div>

        <header>
          <h1 className="title-1 text-ink">Privacy Policy — NBA GBQ API &amp; Custom GPT</h1>
          <p className="mt-2 text-sm text-ink-48">
            Effective: 2025-10-02 · Moved to this site: December 2026
          </p>
        </header>

        <Section title="What this covers">
          <p>
            This policy covers the NBA GBQ API hosted at{" "}
            <code className="break-all">{API_URL}</code> and the Custom GPT that calls it
            (together, the &ldquo;Service&rdquo;). The Service returns NBA statistics and
            z-scores.
          </p>
        </Section>

        <Section title="What data is processed">
          <ul className="list-disc list-inside space-y-1">
            <li>The prompts you enter into the GPT (for example dates and player IDs).</li>
            <li>
              HTTP request metadata logged by the API platform, such as timestamp, path,
              status code and IP address, according to the cloud logging settings.
            </li>
          </ul>
        </Section>

        <Section title="How data is used">
          <ul className="list-disc list-inside space-y-1">
            <li>To generate answers (query BigQuery and return results).</li>
            <li>To monitor reliability and abuse (basic request logging and error diagnostics).</li>
          </ul>
        </Section>

        <Section title="Data sharing">
          <ul className="list-disc list-inside space-y-1">
            <li>We do not sell personal data.</li>
            <li>
              Infrastructure providers (Google Cloud) process logs and metrics to operate
              the Service.
            </li>
          </ul>
        </Section>

        <Section title="Retention">
          <ul className="list-disc list-inside space-y-1">
            <li>API logs are kept according to the project&apos;s Google Cloud Logging retention settings.</li>
            <li>No separate database is kept for user prompts beyond normal logs.</li>
          </ul>
        </Section>

        <Section title="Security">
          <ul className="list-disc list-inside space-y-1">
            <li>All traffic is encrypted with HTTPS.</li>
            <li>Access to cloud resources is restricted to project administrators.</li>
          </ul>
        </Section>

        <Section title="Your choices">
          <ul className="list-disc list-inside space-y-1">
            <li>Do not submit personal or sensitive data to the GPT.</li>
            <li>
              You may request deletion of logs that reasonably identify you, subject to the
              technical limits of cloud logging.
            </li>
          </ul>
        </Section>

        <Section title="Children">
          <p>The Service is not intended for children under 13.</p>
        </Section>

        <Section title="Changes">
          <p>We may update this policy; changes will be posted on this page.</p>
        </Section>
      </div>
    </main>
  );
}
