interface GitHubReadyProps {
  onContinue: () => void;
}

export function GitHubReady({ onContinue }: GitHubReadyProps) {
  return (
    <section className="mx-auto w-full max-w-sm rounded-[4px] border border-border bg-bg-secondary px-4 py-4 shadow-card sm:px-5 sm:py-5">
      <div className="mx-auto flex max-w-[18rem] flex-col items-center text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-[4px] border border-border bg-bg-primary text-teal">
          <svg viewBox="0 0 32 32" className="h-6 w-6 text-teal" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M 16 4 C 9.382813 4 4 9.382813 4 16 C 4 22.617188 9.382813 28 16 28 C 22.617188 28 28 22.617188 28 16 C 28 9.382813 22.617188 4 16 4 Z M 16 6 C 21.535156 6 26 10.464844 26 16 C 26 21.535156 21.535156 26 16 26 C 10.464844 26 6 21.535156 6 16 C 6 10.464844 10.464844 6 16 6 Z M 11.5 12 C 10.671875 12 10 12.671875 10 13.5 C 10 14.328125 10.671875 15 11.5 15 C 12.328125 15 13 14.328125 13 13.5 C 13 12.671875 12.328125 12 11.5 12 Z M 18 13 L 18 15 L 23 15 L 23 13 Z M 20.96875 17.03125 C 20.96875 18.714844 20.292969 19.882813 19.3125 20.71875 C 18.332031 21.554688 17.035156 22 16 22 C 13.878906 22 12.4375 21.140625 11.3125 20.03125 L 9.90625 21.46875 C 11.300781 22.839844 13.320313 24 16 24 C 17.554688 24 19.261719 23.414063 20.625 22.25 C 21.988281 21.085938 22.96875 19.289063 22.96875 17.03125 Z" />
          </svg>
        </div>

        <h1 className="mt-5 text-2xl font-semibold tracking-[-0.03em] text-content-primary">
          You’re ready to move forward.
        </h1>
        <p className="mt-3 max-w-sm text-sm text-content-secondary">
          Surface has the GitHub access flow ready, and you can continue into the application once the integration is connected.
        </p>

        <button
          type="button"
          onClick={onContinue}
          className="mt-6 inline-flex items-center justify-center rounded-[4px] bg-teal px-3 py-2.5 text-sm font-semibold text-black transition duration-150 hover:bg-teal/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary"
        >
          Continue to Surface
        </button>
      </div>
    </section>
  );
}
