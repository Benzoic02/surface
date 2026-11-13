import Image from "next/image";
import { GitHubButton } from "./GithubButton";

interface LoginScreenProps {
  onContinue: () => void;
  notice?: string | null;
}

export function LoginScreen({ onContinue, notice }: LoginScreenProps) {
  return (
    <section className="mx-auto w-full max-w-sm rounded-[4px] border border-border bg-bg-secondary px-4 py-4 shadow-card sm:px-5 sm:py-5">
      <div className="mx-auto flex max-w-[18rem] flex-col items-center text-center">
        <div className="mb-5 flex h-12 w-12 items-center justify-center">
          <Image
            src="/surface_logo.svg"
            alt="Surface logo"
            width={36}
            height={36}
            className="h-10 w-10"
          />
        </div>

        <h1 className="mt-0 text-2xl font-semibold leading-tight tracking-[-0.03em] text-content-primary">
          Spend your review time where it changes the outcome.
        </h1>
        <p className="mt-3 text-sm text-content-secondary">
          Surface analyzes your pull requests and surfaces the changes that deserve human judgment.
        </p>
        {notice ? (
          <p role="status" className="mt-4 text-sm text-teal">
            {notice}
          </p>
        ) : null}
      </div>

      <div className="mt-6 grid gap-3">
        <GitHubButton onClick={onContinue} />
        <p className="text-center text-sm text-content-muted">
          Sign in or create your Surface account with GitHub.
        </p>
      </div>

      <p className="mt-5 text-center text-xs leading-6 text-content-muted">
        By continuing, you agree to the{' '}
        <a
          href="#"
          onClick={(event) => event.preventDefault()}
          className="text-content-primary underline decoration-dotted underline-offset-4 hover:text-teal"
        >
          Terms of Service
        </a>{' '}
        and{' '}
        <a
          href="#"
          onClick={(event) => event.preventDefault()}
          className="text-content-primary underline decoration-dotted underline-offset-4 hover:text-teal"
        >
          Privacy Policy
        </a>
        .
      </p>

    </section>
  );
}
