export type ConnectionDiagnosticFacts = {
  userFound: boolean;
  installationFound: boolean;
  installationBelongsToUser: boolean;
  installationActive: boolean;
  accessibleRepositoryCount: number;
  syncedRepositoryCount: number;
  unsyncedAccessibleRepositoryCount: number;
  webhookReceived: boolean;
  webhookFailed: boolean;
  webhookProcessedWithoutJob: boolean;
  jobStatus: string | null;
  workerAttempts: number;
  analysisFailed: boolean;
  analysisStale: boolean;
  currentResultFound: boolean;
  dashboardAssessmentFound: boolean;
};

export function getConnectionDiagnosticStates(facts: ConnectionDiagnosticFacts): string[] {
  const states: string[] = [];
  if (!facts.userFound) states.push("A_SURFACE_USER_MISSING");
  if (!facts.installationFound) states.push("B_GITHUB_INSTALLATION_MISSING");
  if (facts.installationFound && !facts.installationBelongsToUser) states.push("C_INSTALLATION_BELONGS_TO_ANOTHER_USER");
  if (facts.installationFound && !facts.installationActive) states.push("D_INSTALLATION_INACTIVE");
  if (facts.installationFound && facts.accessibleRepositoryCount === 0) states.push("E_INSTALLATION_REPOSITORY_INACCESSIBLE");
  if (facts.unsyncedAccessibleRepositoryCount > 0) states.push("F_ACCESSIBLE_REPOSITORY_MISSING_FROM_SURFACE");
  if (facts.syncedRepositoryCount > 0 && !facts.installationFound) states.push("G_SURFACE_REPOSITORY_WITHOUT_INSTALLATION");
  if (facts.installationFound && !facts.webhookReceived) states.push("H_NO_WEBHOOK_DELIVERIES_RECEIVED");
  if (facts.webhookFailed) states.push("I_WEBHOOK_PROCESSING_FAILED");
  if (facts.webhookProcessedWithoutJob) states.push("J_WEBHOOK_PROCESSED_WITHOUT_JOB");
  if (facts.jobStatus === "queued" && facts.workerAttempts === 0) states.push("K_JOB_CREATED_WORKER_NOT_EXECUTED");
  if (facts.analysisFailed) states.push("L_ANALYSIS_FAILED");
  if (facts.analysisStale) states.push("M_ANALYSIS_RESULT_STALE");
  if (facts.currentResultFound && !facts.dashboardAssessmentFound) states.push("N_CURRENT_RESULT_NOT_VISIBLE");
  return states;
}
