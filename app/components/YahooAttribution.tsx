/**
 * Attribution required by our Yahoo Fantasy API agreement: shown in the footer of every page.
 */
export default function YahooAttribution() {
  return (
    <footer className="border-t border-hairline px-6 py-6 text-center">
      <p className="caption text-ink-48">
        Fantasy data provided by{" "}
        <a
          href="https://sports.yahoo.com/fantasy/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-ink-48 underline hover:text-primary"
        >
          Yahoo Fantasy
        </a>
      </p>
    </footer>
  );
}
