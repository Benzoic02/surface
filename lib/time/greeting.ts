export type GreetingPeriod = "morning" | "afternoon" | "evening" | "night";

export type GreetingDetails = {
  period: GreetingPeriod;
  text: string;
};

export function getGreetingPeriod(hour: number): GreetingPeriod {
  if (hour >= 5 && hour < 12) {
    return "morning";
  }

  if (hour >= 12 && hour < 17) {
    return "afternoon";
  }

  if (hour >= 17 && hour < 21) {
    return "evening";
  }

  return "night";
}

function getLocalHour(date: Date, timeZone: string) {
  const hourPart = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    hourCycle: "h23",
  })
    .formatToParts(date)
    .find((part) => part.type === "hour")?.value;

  const hour = Number(hourPart);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new Error(`Unable to determine the local hour for timezone ${timeZone}.`);
  }

  return hour;
}

function getUsableFirstName(name: string | null | undefined) {
  const firstName = name?.trim().split(/\s+/)[0];
  if (!firstName || ["null", "undefined", "user", "surface"].includes(firstName.toLowerCase())) {
    return null;
  }

  return firstName;
}

export function getGreetingText(period: GreetingPeriod, name?: string | null) {
  const labels: Record<GreetingPeriod, string> = {
    morning: "Good morning",
    afternoon: "Good afternoon",
    evening: "Good evening",
    night: "Good night",
  };
  const label = labels[period];
  const firstName = getUsableFirstName(name);

  return `${label}${firstName ? `, ${firstName}` : ""}`;
}

export function getTimeBasedGreetingDetails(date: Date, timeZone: string, name?: string | null): GreetingDetails {
  const period = getGreetingPeriod(getLocalHour(date, timeZone));
  return { period, text: getGreetingText(period, name) };
}

export function getTimeBasedGreeting(date: Date, timeZone: string, name?: string | null) {
  return getTimeBasedGreetingDetails(date, timeZone, name).text;
}

export function getNextGreetingBoundaryDelay(date: Date, timeZone: string) {
  const currentPeriod = getGreetingPeriod(getLocalHour(date, timeZone));
  const nextMinute = new Date(date.getTime() + (60_000 - (date.getTime() % 60_000)));

  for (let minute = 0; minute <= 24 * 60; minute += 1) {
    const candidate = new Date(nextMinute.getTime() + minute * 60_000);
    if (getGreetingPeriod(getLocalHour(candidate, timeZone)) !== currentPeriod) {
      return Math.max(candidate.getTime() - date.getTime(), 1_000);
    }
  }

  return 60_000;
}
