import { AlertTriangle } from "lucide-react";

interface GitHubErrorProps {
  message?: string | null;
  onRetry: () => void;
  onBack: () => void;
}

export function GitHubError({ message, onRetry, onBack }: GitHubErrorProps) {
  return (
    <section className="mx-auto w-full max-w-sm rounded-[4px] border border-danger/20 bg-bg-secondary px-4 py-4 shadow-card sm:px-5 sm:py-5">
      <div className="mx-auto flex max-w-[18rem] flex-col items-center text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-[4px] border border-danger/30 bg-[#2a101d] text-danger">
          <AlertTriangle className="h-6 w-6" />
        </div>

        <h1 className="mt-5 text-2xl font-semibold tracking-[-0.03em] text-content-primary">
          GitHub connection failed.
        </h1>
        <p className="mt-4 text-body text-content-secondary">
          {message ?? "We couldn't complete the connection. Please try again."}
        </p>

        <div className="mt-5 flex w-full flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex w-full items-center justify-center rounded-[4px] bg-teal px-5 py-4 text-sm font-semibold text-black transition duration-150 hover:bg-teal/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex w-full items-center justify-center rounded-[4px] border border-border bg-bg-primary px-5 py-4 text-sm font-semibold text-content-primary transition duration-150 hover:border-teal/40 hover:text-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary sm:w-auto"
          >
            Back to login
          </button>
        </div>
      </div>
    </section>
  );
}
