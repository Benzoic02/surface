import { CheckCircle2, Lock } from "lucide-react";

const repositories = [
  { name: "api-server", owner: "acme", visibility: "Private" },
  { name: "web-frontend", owner: "acme", visibility: "Private" },
  { name: "mobile-app", owner: "acme", visibility: "Public" },
];

interface RepositorySelectorProps {
  selected: string[];
  onToggle: (repoName: string) => void;
  onContinue: () => void;
  onSelectAll: () => void;
}

export function RepositorySelector({
  selected,
  onToggle,
  onContinue,
  onSelectAll,
}: RepositorySelectorProps) {
  const allSelected = repositories.every((repo) => selected.includes(repo.name));

  return (
    <section className="mx-auto w-full max-w-2xl rounded-[4px] border border-border bg-bg-secondary px-4 py-4 shadow-card sm:px-5 sm:py-5">
      <div className="flex flex-col gap-4 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[4px] border border-border bg-bg-primary text-teal">
          <svg viewBox="0 0 512 448" className="h-8 w-8 text-teal" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <g transform="translate(0,-604.3622)">
              <path d="M 98.937501,604.36297 C 79.597548,604.36297 64,619.96052 64,639.30047 l 0,29.0625 0,103.1875 72.8125,-72.81249 c 9.37524,-9.37525 24.43726,-9.37525 33.8125,0 l 184.06249,184.06249 c 9.37526,9.37524 9.37526,24.43725 0,33.81248 l -71.74999,71.75002 229.0625,0 0,-320 -224,0 0,-29.0625 c 0,-19.33995 -15.59755,-34.9375 -34.9375,-34.9375 l -154.124999,0 z" />
              <path d="m 152.00061,748.3622 c -4.09587,0 -8.19133,1.56872 -11.32979,4.70719 l -24.63778,24.63778 27.59654,27.59512 a 26.307708,26.307708 0 0 1 8.37103,-1.40159 26.307708,26.307708 0 0 1 26.3077,26.30771 26.307708,26.307708 0 0 1 -1.39445,8.37816 l 36.86961,36.86962 a 26.307708,26.307708 0 0 1 8.37103,-1.4016 26.307708,26.307708 0 0 1 26.30771,26.30771 26.307708,26.307708 0 0 1 -26.30771,26.30771 26.307708,26.307708 0 0 1 -26.30771,-26.30771 26.307708,26.307708 0 0 1 1.39445,-8.37673 l -33.54832,-33.54832 0,88.5473 a 26.307708,26.307708 0 0 1 14.61539,23.53164 26.307708,26.307708 0 0 1 -26.3077,26.30771 26.307708,26.307708 0 0 1 -26.30771,-26.30771 26.307708,26.307708 0 0 1 14.61539,-23.55447 l 0,-93.22167 a 26.307708,26.307708 0 0 1 -14.61539,-23.53164 26.307708,26.307708 0 0 1 1.39446,-8.37674 L 99.497944,794.24226 4.7076932,889.03251 c -6.2769243,6.27693 -6.2769243,16.38264 0,22.65958 L 140.67082,1047.6553 c 6.27693,6.2768 16.38264,6.2768 22.65957,0 L 299.29352,911.69209 c 6.27693,-6.27694 6.27693,-16.38265 0,-22.65958 L 163.33039,753.06939 c -3.13846,-3.13847 -7.23392,-4.70719 -11.32978,-4.70719 z" />
            </g>
          </svg>
        </div>
        <h1 className="text-2xl font-semibold tracking-[-0.03em] text-content-primary">
          Choose your repositories.
        </h1>
        <p className="text-body text-content-secondary">
          Surface needs access to your repositories to analyze pull requests and identify the changes that deserve your attention.
        </p>
      </div>

      <div className="mt-6 rounded-[4px] border border-border bg-bg-primary p-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-content-primary">Select repositories</p>
            <p className="text-sm text-content-muted">Choose the repositories you want Surface to analyze.</p>
          </div>
          <button
            type="button"
            onClick={onSelectAll}
            className="inline-flex items-center rounded-[4px] border border-border bg-bg-secondary px-2.5 py-2 text-sm font-semibold text-content-primary transition duration-150 hover:border-teal/40 hover:text-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary"
          >
            {allSelected ? "Deselect all" : "Select all"}
          </button>
        </div>

        <div className="mt-5 grid gap-3">
          {repositories.map((repo) => {
            const checked = selected.includes(repo.name);
            return (
              <button
                key={repo.name}
                type="button"
                onClick={() => onToggle(repo.name)}
                className={`flex w-full items-center justify-between gap-4 rounded-[4px] border px-3 py-3 text-left transition duration-150 ${
                  checked ? "border-teal/40 bg-teal/10" : "border-border bg-bg-secondary hover:border-teal/30"
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-content-primary">{repo.name}</p>
                  <p className="mt-1 text-sm text-content-muted">
                    {repo.owner} · {repo.visibility}
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-bg-primary">
                  {checked ? (
                    <CheckCircle2 className="h-4 w-4 text-teal" />
                  ) : (
                    <Lock className="h-4 w-4 text-content-muted" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-between">
        <button
          type="button"
          onClick={onContinue}
          className="inline-flex w-full items-center justify-center rounded-[4px] bg-teal px-3 py-2.5 text-sm font-semibold text-black transition duration-150 hover:bg-teal/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary sm:w-auto"
        >
          Continue
        </button>
        <button
          type="button"
          className="inline-flex w-full items-center justify-center rounded-[4px] border border-border bg-bg-primary px-5 py-4 text-sm font-semibold text-content-primary transition duration-150 hover:border-teal/40 hover:text-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary sm:w-auto"
        >
          Continue without connecting
        </button>
      </div>
    </section>
  );
}
