interface GitHubConnectingProps {
  onNext: () => void;
  onCancel: () => void;
}

export function GitHubConnecting({ onNext, onCancel }: GitHubConnectingProps) {
  return (
    <section className="mx-auto w-full max-w-sm rounded-[4px] border border-border bg-bg-secondary px-4 py-4 shadow-card sm:px-5 sm:py-5">
      <div className="mx-auto flex max-w-[18rem] flex-col items-center text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-[4px] border border-border bg-bg-primary">
          <svg viewBox="0 0 51.682 51.682" className="h-6 w-6 text-teal" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M43.02,0c-3.509,0-6.452,2.331-7.454,5.514h-9.389c-1.291,0-2.336,1.046-2.336,2.337L23.839,18.45c-3.182,1.001-5.512,3.946-5.512,7.454c0,3.509,2.33,6.453,5.512,7.455v8.134l-7.724,0.003c-1.002-3.184-3.945-5.514-7.455-5.514c-4.328,0-7.85,3.521-7.85,7.851c0,4.327,3.521,7.849,7.85,7.849c3.51,0,6.454-2.33,7.455-5.512l10.062-0.002c1.291,0,2.337-1.047,2.337-2.338V33.36c3.183-1.002,5.514-3.946,5.514-7.455c0-3.508-2.331-6.453-5.514-7.454l0.001-8.262h7.051c1.002,3.182,3.945,5.511,7.454,5.511c4.329,0,7.851-3.521,7.851-7.848C50.87,3.523,47.349,0,43.02,0z M8.66,47.008c-1.751,0-3.176-1.425-3.176-3.175c0-1.751,1.425-3.177,3.176-3.177s3.176,1.426,3.176,3.177C11.836,45.583,10.411,47.008,8.66,47.008z M26.177,29.08c-1.752,0-3.176-1.424-3.176-3.176c0-1.751,1.424-3.176,3.176-3.176s3.176,1.425,3.176,3.176C29.353,27.656,27.929,29.08,26.177,29.08z M43.02,11.026c-1.751,0-3.175-1.424-3.175-3.174c0-1.751,1.424-3.177,3.175-3.177s3.177,1.426,3.177,3.177C46.196,9.601,44.771,11.026,43.02,11.026z" fill="currentColor"/>
          </svg>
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
