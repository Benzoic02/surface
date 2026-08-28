interface GitHubConnectingProps {
  onNext: () => void;
  onCancel: () => void;
}

export function GitHubConnecting({ onNext, onCancel }: GitHubConnectingProps) {
  return (
    <section className="mx-auto w-full max-w-2xl rounded-[4px] border border-border bg-bg-secondary px-4 py-4 shadow-card sm:px-5 sm:py-5">
      <div className="mx-auto flex w-full flex-col items-center text-center">
        <div className="flex h-12 w-12 items-center justify-center">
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
          className="mt-5 flex items-center gap-1 text-left"
        >
          <svg
            fill="#42F5C8FF"
            viewBox="0 0 24 24"
            xmlns="http://www.w3.org/2000/svg"
            className="h-6 w-6 shrink-0"
            aria-hidden="true"
          >
            <circle cx="4" cy="12" r="0">
              <animate begin="0;spinner_z0Or.end" attributeName="r" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="0;3" fill="freeze" />
              <animate begin="spinner_OLMs.end" attributeName="cx" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="4;12" fill="freeze" />
              <animate begin="spinner_UHR2.end" attributeName="cx" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="12;20" fill="freeze" />
              <animate id="spinner_lo66" begin="spinner_Aguh.end" attributeName="r" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="3;0" fill="freeze" />
              <animate id="spinner_z0Or" begin="spinner_lo66.end" attributeName="cx" dur="0.001s" values="20;4" fill="freeze" />
            </circle>
            <circle cx="4" cy="12" r="3">
              <animate begin="0;spinner_z0Or.end" attributeName="cx" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="4;12" fill="freeze" />
              <animate begin="spinner_OLMs.end" attributeName="cx" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="12;20" fill="freeze" />
              <animate id="spinner_JsnR" begin="spinner_UHR2.end" attributeName="r" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="3;0" fill="freeze" />
              <animate id="spinner_Aguh" begin="spinner_JsnR.end" attributeName="cx" dur="0.001s" values="20;4" fill="freeze" />
              <animate begin="spinner_Aguh.end" attributeName="r" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="0;3" fill="freeze" />
            </circle>
            <circle cx="12" cy="12" r="3">
              <animate begin="0;spinner_z0Or.end" attributeName="cx" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="12;20" fill="freeze" />
              <animate id="spinner_hSjk" begin="spinner_OLMs.end" attributeName="r" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="3;0" fill="freeze" />
              <animate id="spinner_UHR2" begin="spinner_hSjk.end" attributeName="cx" dur="0.001s" values="20;4" fill="freeze" />
              <animate begin="spinner_UHR2.end" attributeName="r" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="0;3" fill="freeze" />
              <animate begin="spinner_Aguh.end" attributeName="cx" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="4;12" fill="freeze" />
            </circle>
            <circle cx="20" cy="12" r="3">
              <animate id="spinner_4v5M" begin="0;spinner_z0Or.end" attributeName="r" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="3;0" fill="freeze" />
              <animate id="spinner_OLMs" begin="spinner_4v5M.end" attributeName="cx" dur="0.001s" values="20;4" fill="freeze" />
              <animate begin="spinner_OLMs.end" attributeName="r" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="0;3" fill="freeze" />
              <animate begin="spinner_UHR2.end" attributeName="cx" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="4;12" fill="freeze" />
              <animate begin="spinner_Aguh.end" attributeName="cx" calcMode="spline" dur="0.5s" keySplines=".36,.6,.31,1" values="12;20" fill="freeze" />
            </circle>
          </svg>
          <span className="text-sm text-content-muted">Waiting for GitHub authorization...</span>
        </div>

        <div className="mt-5 flex w-full flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={onNext}
            className="inline-flex w-full items-center justify-center whitespace-nowrap rounded-[4px] bg-teal px-3 py-2.5 text-sm font-semibold text-black transition duration-150 hover:bg-teal/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary sm:w-auto"
          >
            Continue to repository setup
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex w-full items-center justify-center whitespace-nowrap rounded-[4px] border border-border bg-bg-primary px-3 py-2.5 text-sm font-semibold text-content-primary transition duration-150 hover:border-teal/40 hover:text-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary sm:w-auto"
          >
            Back to login
          </button>
        </div>
      </div>
    </section>
  );
}
