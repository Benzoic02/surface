import { describe, expect, it } from "vitest";

import { getConnectionDiagnosticStates, type ConnectionDiagnosticFacts } from "@/lib/github/connection-diagnostics";

const base: ConnectionDiagnosticFacts = {
  userFound: true,
  installationFound: true,
  installationBelongsToUser: true,
  installationActive: true,
  accessibleRepositoryCount: 1,
  syncedRepositoryCount: 1,
  unsyncedAccessibleRepositoryCount: 0,
  webhookReceived: true,
  webhookFailed: false,
  webhookProcessedWithoutJob: false,
  jobStatus: "completed",
  workerAttempts: 1,
  analysisFailed: false,
  analysisStale: false,
  currentResultFound: true,
  dashboardAssessmentFound: true,
};

describe("GitHub connection diagnostic states", () => {
  const cases: Array<[keyof ConnectionDiagnosticFacts, string, unknown]> = [
    ["userFound", "A_SURFACE_USER_MISSING", false],
    ["installationFound", "B_GITHUB_INSTALLATION_MISSING", false],
    ["installationBelongsToUser", "C_INSTALLATION_BELONGS_TO_ANOTHER_USER", false],
    ["installationActive", "D_INSTALLATION_INACTIVE", false],
    ["accessibleRepositoryCount", "E_INSTALLATION_REPOSITORY_INACCESSIBLE", 0],
    ["unsyncedAccessibleRepositoryCount", "F_ACCESSIBLE_REPOSITORY_MISSING_FROM_SURFACE", 1],
    ["syncedRepositoryCount", "G_SURFACE_REPOSITORY_WITHOUT_INSTALLATION", 1],
    ["webhookReceived", "H_NO_WEBHOOK_DELIVERIES_RECEIVED", false],
    ["webhookFailed", "I_WEBHOOK_PROCESSING_FAILED", true],
    ["webhookProcessedWithoutJob", "J_WEBHOOK_PROCESSED_WITHOUT_JOB", true],
    ["jobStatus", "K_JOB_CREATED_WORKER_NOT_EXECUTED", "queued"],
    ["analysisFailed", "L_ANALYSIS_FAILED", true],
    ["analysisStale", "M_ANALYSIS_RESULT_STALE", true],
    ["dashboardAssessmentFound", "N_CURRENT_RESULT_NOT_VISIBLE", false],
  ];

  for (const [field, expected, value] of cases) {
    it(`reports ${expected}`, () => {
      const facts = { ...base, [field]: value };
      if (field === "jobStatus") facts.workerAttempts = 0;
      if (field === "dashboardAssessmentFound") facts.currentResultFound = true;
      if (field === "installationFound") facts.installationBelongsToUser = false;
      if (field === "syncedRepositoryCount") facts.installationFound = false;
      expect(getConnectionDiagnosticStates(facts)).toContain(expected);
    });
  }
});
