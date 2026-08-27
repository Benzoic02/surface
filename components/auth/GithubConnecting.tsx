interface GitHubConnectingProps {
  onNext: () => void;
  onCancel: () => void;
}

export function GitHubConnecting({ onNext, onCancel }: GitHubConnectingProps) {
  return (
    <section className="mx-auto w-full max-w-sm rounded-[4px] border border-border bg-bg-secondary px-4 py-4 shadow-card sm:px-5 sm:py-5">
      <div className="mx-auto flex max-w-[18rem] flex-col items-center text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-[4px] border border-border bg-bg-primary">
          <img src="/insight-svgrepo-com.svg" alt="" className="h-6 w-6" aria-hidden="true" />
        </div>

        <h1 className="mt-5 text-2xl font-semibold tracking-[-0.03em] text-content-primary">
          Connecting to GitHub...
        </h1>
        <p className="mt-3 text-sm text-content-secondary">
          Surface is opening the GitHub authorization flow. This interface is a prototype of the GitHub connection experience.
        </p>

        <div
          role="status"
          aria-live="polite"
          className="mt-5 flex items-center gap-2 rounded-full border border-border bg-bg-primary px-3 py-2.5"
        >
          <div className="h-2.5 w-2.5 rounded-full bg-teal animate-pulse" />
          <div className="h-2.5 w-2.5 rounded-full bg-teal/70 animate-pulse delay-150" />
          <div className="h-2.5 w-2.5 rounded-full bg-teal/40 animate-pulse delay-300" />
          <span className="text-sm text-content-muted">Waiting for GitHub authorization...</span>
        </div>

        <div className="mt-5 flex w-full flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={onNext}
            className="inline-flex w-full items-center justify-center rounded-[4px] bg-teal px-3 py-2.5 text-sm font-semibold text-black transition duration-150 hover:bg-teal/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary sm:w-auto"
          >
            Continue to repository setup
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex w-full items-center justify-center rounded-[4px] border border-border bg-bg-primary px-3 py-2.5 text-sm font-semibold text-content-primary transition duration-150 hover:border-teal/40 hover:text-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary sm:w-auto"
          >
            Back to login
          </button>
        </div>
      </div>
    </section>
  );
}
