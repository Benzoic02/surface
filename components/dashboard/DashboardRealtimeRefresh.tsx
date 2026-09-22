"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function DashboardRealtimeRefresh({ userId }: { userId: string }) {
  const router = useRouter();
  const wasSubscribed = useRef(false);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const refresh = () => {
      if (refreshTimer.current !== null) return;
      refreshTimer.current = setTimeout(() => {
        refreshTimer.current = null;
        router.refresh();
      }, 100);
    };
    const channel = supabase
      .channel(`surface-dashboard-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "analysis_jobs", filter: `user_id=eq.${userId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "analysis_runs", filter: `user_id=eq.${userId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "analysis_results" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "findings" }, refresh)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          if (wasSubscribed.current) refresh();
          wasSubscribed.current = true;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          refresh();
        }
      });

    return () => {
      wasSubscribed.current = false;
      if (refreshTimer.current !== null) {
        clearTimeout(refreshTimer.current);
        refreshTimer.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [router, userId]);

  return null;
}