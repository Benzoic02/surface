interface GitHubConnectProps {
  onConnect: () => void;
  onContinueWithout: () => void;
}

export function GitHubConnect({ onConnect, onContinueWithout }: GitHubConnectProps) {
  return (
    <section className="mx-auto w-full max-w-sm rounded-[4px] border border-border bg-bg-secondary px-4 py-4 shadow-card sm:px-5 sm:py-5">
      <div className="flex flex-col items-center text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-[4px] border border-border bg-bg-primary text-teal">
          <img src="/repo-git-svgrepo-com.svg" alt="" aria-hidden="true" className="h-8 w-8" />
        </div>

        <h1 className="mt-1 text-2xl font-semibold tracking-[-0.03em] text-content-primary">
          Connect GitHub.
        </h1>
        <p className="mt-3 max-w-sm text-sm text-content-secondary">
          Install Surface AI to give Surface access to the repositories you choose and keep the GitHub App installation as the source of access.
        </p>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <button
          type="button"
          onClick={onConnect}
          className="inline-flex w-full items-center justify-center rounded-[4px] bg-teal px-3 py-2.5 text-sm font-semibold text-black transition duration-150 hover:bg-teal/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary"
        >
          Continue to GitHub
        </button>
        <button
          type="button"
          onClick={onContinueWithout}
          className="inline-flex w-full items-center justify-center rounded-[4px] border border-border bg-bg-primary px-3 py-2.5 text-sm font-semibold text-content-primary transition duration-150 hover:border-teal/40 hover:text-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary"
        >
          Continue without connecting
        </button>
      </div>
    </section>
  );
}
