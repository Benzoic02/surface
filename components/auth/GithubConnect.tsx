interface GitHubConnectProps {
  onConnect: () => void;
  onContinueWithout: () => void;
}

export function GitHubConnect({ onConnect, onContinueWithout }: GitHubConnectProps) {
  return (
    <section className="mx-auto w-full max-w-sm rounded-[4px] border border-border bg-bg-secondary px-4 py-4 shadow-card sm:px-5 sm:py-5">
      <div className="flex flex-col items-center text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-[4px] border border-border bg-bg-primary text-teal">
          <svg viewBox="0 0 502.707 502.707" className="h-6 w-6 text-teal" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M486.863,300.74V172.911h-69.587v-27.093H291.734v74.16H115.069c0-25.065,0-47.866,0-65.036h95.882V27.093h-69.544V0H15.822v154.986h72.327v284.907h203.607v62.814h195.129V374.792h-69.587v-27.093H291.756v65.23c-44.867,0-157.855,0-176.665,0c0-13.007,0-93.294,0-166.009h176.665v53.819C291.756,300.74,486.863,300.74,486.863,300.74z" fill="currentColor"/>
          </svg>
        </div>

        <h1 className="mt-5 text-2xl font-semibold tracking-[-0.03em] text-content-primary">
          Connect your GitHub repositories.
        </h1>
        <p className="mt-3 max-w-sm text-sm text-content-secondary">
          Surface needs access to your repositories to analyze pull requests and identify the changes that deserve your attention.
        </p>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <button
          type="button"
          onClick={onConnect}
          className="inline-flex w-full items-center justify-center rounded-[4px] bg-teal px-3 py-2.5 text-sm font-semibold text-black transition duration-150 hover:bg-teal/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary"
        >
          Connect GitHub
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
