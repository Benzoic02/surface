"use client";

export function SearchEmptyState({ query }: { query: string }) {
  return (
    <div className="px-3 py-4">
      <p className="text-small text-content-primary">No results for &ldquo;{query}&rdquo;</p>
      <p className="mt-3 text-caption uppercase tracking-[0.18em] text-content-muted">Try searching for</p>
      <ul className="mt-2 space-y-1 text-small text-content-muted">
        <li>a repository</li>
        <li>a pull request</li>
        <li>an author</li>
        <li>a keyword</li>
      </ul>
    </div>
  );
}
