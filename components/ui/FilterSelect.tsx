"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export type FilterOption<T extends string> = {
  value: T;
  label: string;
};

export function FilterSelect<T extends string>({
  value,
  options,
  onChange,
  label,
  className = "",
}: {
  value: T;
  options: FilterOption<T>[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (!ref.current) return;
      if (!ref.current.contains(event.target as Node)) setOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  const selected = options.find((option) => option.value === value) ?? options[0];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className={`flex min-w-[148px] items-center justify-between gap-2 rounded-[4px] border border-border bg-[#111111] px-2.5 py-1.5 text-left text-small font-medium text-content-primary shadow-[inset_0_0_0_1px_rgba(255,255,255,0.01)] transition hover:border-teal/40 hover:bg-[#171717] focus:outline-none focus:border-teal/40 ${className}`}
      >
        <span className="truncate text-content-primary">{selected?.label ?? value}</span>
        <ChevronDown size={14} className={`shrink-0 text-content-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open ? (
        <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-[4px] border border-border bg-[#111111] shadow-[0_12px_30px_rgba(0,0,0,0.28)]">
          <div role="listbox" aria-label={label} className="py-1">
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={option.value === value}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-small transition ${
                  option.value === value ? "bg-[#1d1d1d] text-content-primary" : "text-content-secondary hover:bg-[#1a1a1a] hover:text-content-primary"
                }`}
                title={option.label}
              >
                <span>{option.label}</span>
                {option.value === value ? <span className="h-1.5 w-1.5 rounded-full bg-teal" /> : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
