"use client";

import { useEffect, useState } from "react";
import { getNextGreetingBoundaryDelay, getTimeBasedGreetingDetails, type GreetingDetails } from "@/lib/time/greeting";

export default function TimeAwareGreeting({ name }: { name?: string | null }) {
  const [greeting, setGreeting] = useState<GreetingDetails | null>(null);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const updateGreeting = () => {
      const now = new Date();
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setGreeting(getTimeBasedGreetingDetails(now, timeZone, name));
      timeoutId = setTimeout(updateGreeting, getNextGreetingBoundaryDelay(now, timeZone));
    };

    const handleEnvironmentChange = () => {
      updateGreeting();
    };

    updateGreeting();
    window.addEventListener("focus", handleEnvironmentChange);
    document.addEventListener("visibilitychange", handleEnvironmentChange);

    return () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      window.removeEventListener("focus", handleEnvironmentChange);
      document.removeEventListener("visibilitychange", handleEnvironmentChange);
    };
  }, [name]);

  return (
    <span className="inline-flex items-center gap-2" aria-live="polite">
      <span className={greeting ? undefined : "invisible"}>
        {greeting?.text ?? "Good morning"}
      </span>
      <img
        src={greeting?.period === "morning" || greeting?.period === "afternoon" ? "/sun-with-face-svgrepo-com.svg" : "/moon-svgrepo-com.svg"}
        alt=""
        aria-hidden="true"
        className={`h-7 w-7 shrink-0 object-contain ${greeting ? undefined : "invisible"}`}
      />
    </span>
  );
}
