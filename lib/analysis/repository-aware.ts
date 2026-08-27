import type { SurfaceAnalysisFile, SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";

export type RepositoryPathClassification =
  | "authentication"
  | "authorization"
  | "security"
  | "payments"
  | "billing"
  | "database"
  | "migrations"
  | "api"
  | "backend"
  | "frontend"
  | "infrastructure"
  | "deployment"
  | "ci"
  | "configuration"
  | "dependencies"
  | "tests"
  | "documentation"
  | "generated"
  | "tooling"
  | "unknown";

export type RepositoryDependencyRelationship = "imports" | "exports" | "shared_symbol" | "same_subsystem" | "unknown";

export type RepositoryContextSignal = {
  signal: string;
  contribution: number;
  explanation: string;
};

export type RepositoryDependencyEdge = {
  from: string;
  to: string;
  relationship: RepositoryDependencyRelationship;
  strength: number;
  explanation: string;
};

export type SurfaceRepositoryContext = {
  repositoryName: string;
  defaultBranch?: string;
  language?: string[];
  importantDirectories?: string[];
  importantFiles?: string[];
  pathClassifications?: Record<string, RepositoryPathClassification>;
  dependencyEdges?: RepositoryDependencyEdge[];
  exportedSymbols?: Record<string, string[]>;
  importedSymbols?: Record<string, string[]>;
  apiBoundaries?: string[];
  testLocations?: string[];
  configLocations?: string[];
  generatedLocations?: string[];
  riskConfiguration?: Record<string, number>;
};

export type BlastRadiusAssessment = {
  level: "low" | "medium" | "high" | "critical";
  score: number;
  affectedFilesEstimate: number;
  signals: RepositoryContextSignal[];
};

export type ChangeInteractionEdge = {
  from: string;
  to: string;
  reason: string;
  strength: number;
};

export type ChangeInteractionGraph = {
  edges: ChangeInteractionEdge[];
  summary: {
    relatedPairs: number;
    highRiskClusters: number;
  };
};

export type ValidationStatus = "passed" | "failed" | "unknown";

export type ValidationEvidence = {
  build: { status: ValidationStatus; details?: string };
  test: { status: ValidationStatus; details?: string };
  lint: { status: ValidationStatus; details?: string };
  security: { status: ValidationStatus; details?: string };
  dependency: { status: ValidationStatus; details?: string };
  deployment: { status: ValidationStatus; details?: string };
};

export type RepositoryAwareAttention = {
  repositoryContext?: SurfaceRepositoryContext;
  blastRadius: Record<string, BlastRadiusAssessment>;
  interactionGraph: ChangeInteractionGraph;
  validationEvidence: ValidationEvidence;
  confidence: number;
};

const PATH_CLASSIFICATION_RULES: ReadonlyArray<{ classification: RepositoryPathClassification; patterns: RegExp[]; explanation: string }> = [
  { classification: "authentication", patterns: [/\/auth\//i, /\/authentication\//i, /session\./i, /login\./i, /oauth\./i, /jwt\./i, /middleware\/auth/i], explanation: "Authentication subsystem was detected from the path." },
  { classification: "authorization", patterns: [/\/authorization\//i, /permission/i, /rbac/i, /acl/i, /authorization\./i], explanation: "Authorization logic was detected from the path." },
  { classification: "security", patterns: [/\/security\//i, /security\./i, /sanitize/i, /csrf/i, /crypto/i, /token/i, /secret/i], explanation: "Security-sensitive files were detected from the path." },
  { classification: "payments", patterns: [/\/payments?\//i, /billing/i, /checkout/i, /invoice/i, /stripe/i], explanation: "Payment or billing code was detected from the path." },
  { classification: "billing", patterns: [/billing/i, /invoice/i], explanation: "Billing-related path was detected." },
  { classification: "database", patterns: [/\/db\//i, /database/i, /models?\//i, /schema/i, /tenant/i], explanation: "Database access or models were detected from the path." },
  { classification: "migrations", patterns: [/migrations?/i, /\/supabase\//i, /\.sql$/i], explanation: "Migration or schema change path was detected." },
  { classification: "api", patterns: [/\/api\//i, /\/routes?\//i, /endpoint/i, /handler/i, /controller/i, /graphql/i], explanation: "API boundary files were detected from the path." },
  { classification: "backend", patterns: [/\/server\//i, /\/backend\//i, /services?/i, /lib\//i], explanation: "Backend or service layer path was detected." },
  { classification: "frontend", patterns: [/\/components?\//i, /\/ui\//i, /\/app\//i, /\.tsx$/i, /\.jsx$/i], explanation: "Frontend presentation layer path was detected." },
  { classification: "infrastructure", patterns: [/\/infra\//i, /docker/i, /helm/i, /kubernetes/i, /terraform/i, /nginx/i], explanation: "Infrastructure configuration path detected." },
  { classification: "deployment", patterns: [/\.github\/workflows/i, /deploy/i, /release/i, /deployment/i], explanation: "Deployment configuration path detected." },
  { classification: "ci", patterns: [/\.github\/workflows/i, /ci\//i, /build\//i, /pipeline/i], explanation: "CI configuration path detected." },
  { classification: "configuration", patterns: [/config/i, /\.env/i, /settings/i, /\.ya?ml$/i, /\.toml$/i, /\.json$/i], explanation: "Configuration path detected." },
  { classification: "dependencies", patterns: [/package\.json/i, /package-lock/i, /pnpm-lock/i, /yarn\.lock/i, /requirements\.txt/i, /go\.mod/i], explanation: "Dependency definition path detected." },
  { classification: "tests", patterns: [/\/tests?\//i, /__tests__/i, /\.test\./i, /\.spec\./i, /__snapshots__/i], explanation: "Test path detected." },
  { classification: "documentation", patterns: [/readme/i, /docs?\//i, /\.md$/i, /\.mdx$/i], explanation: "Documentation path detected." },
  { classification: "generated", patterns: [/generated/i, /dist\//i, /build\//i, /coverage\//i, /\.generated\./i], explanation: "Generated output path detected." },
  { classification: "tooling", patterns: [/eslint/i, /prettier/i, /vite/i, /webpack/i, /babel/i, /tailwind/i], explanation: "Tooling and build files were detected." },
];

export const PATH_SENSITIVITY_POLICY: Record<RepositoryPathClassification, number> = {
  authentication: 90,
  authorization: 88,
  security: 95,
  payments: 92,
  billing: 86,
  database: 84,
  migrations: 90,
  api: 78,
  backend: 70,
  frontend: 42,
  infrastructure: 80,
  deployment: 82,
  ci: 64,
  configuration: 60,
  dependencies: 66,
  tests: 18,
  documentation: 5,
  generated: 12,
  tooling: 20,
  unknown: 25,
};

const normalizePath = (value: string): string => value.replace(/\\/g, "/").toLowerCase();
const fileStem = (value: string): string => {
  const normalized = normalizePath(value).split("/").pop() ?? "";
  return normalized.replace(/\.[^/.]+$/, "");
};

export function classifyRepositoryPath(filePath: string): { classification: RepositoryPathClassification; explanation: string } {
  const normalized = normalizePath(filePath);
  const match = PATH_CLASSIFICATION_RULES.find((rule) => rule.patterns.some((pattern) => pattern.test(normalized)));
  if (match) {
    return { classification: match.classification, explanation: match.explanation };
  }

  if (normalized.includes("auth") || normalized.includes("session") || normalized.includes("login")) {
    return { classification: "authentication", explanation: "Authentication semantics were detected from the filename." };
  }

  if (/\.test\.|\.spec\.|\/tests?\//i.test(normalized) || /__tests__/i.test(normalized)) {
    return { classification: "tests", explanation: "Test path detected by filename convention." };
  }

  if (/\.md$|readme|docs\//i.test(normalized)) {
    return { classification: "documentation", explanation: "Documentation path detected by filename convention." };
  }

  return { classification: "unknown", explanation: "Path fell outside the repository-specific classification rules." };
}

export function scorePathSensitivity(filePath: string, repositoryContext?: SurfaceRepositoryContext): {
  classification: RepositoryPathClassification;
  score: number;
  signals: RepositoryContextSignal[];
} {
  const { classification, explanation } = classifyRepositoryPath(filePath);
  const score = PATH_SENSITIVITY_POLICY[classification] ?? PATH_SENSITIVITY_POLICY.unknown;
  const signals: RepositoryContextSignal[] = [{ signal: `${classification}_path`, contribution: score, explanation }];

  if (repositoryContext?.importantDirectories?.some((dir) => normalizePath(filePath).includes(normalizePath(dir)))) {
    signals.push({ signal: "important_directory", contribution: 8, explanation: "The file lives in a repository area marked as important by repository metadata." });
  }

  if (filePath.includes("index") || filePath.includes("shared") || filePath.includes("core")) {
    signals.push({ signal: "shared_surface", contribution: 12, explanation: "The file sits in a shared or central surface, increasing its likely blast radius." });
  }

  return {
    classification,
    score: Math.min(100, score + signals.slice(1).reduce((total, signal) => total + signal.contribution, 0)),
    signals,
  };
}

export function buildRepositoryContext(repositoryName: string, overrides: Partial<SurfaceRepositoryContext> = {}): SurfaceRepositoryContext {
  return {
    repositoryName,
    defaultBranch: "main",
    language: ["typescript"],
    importantDirectories: ["src", "app", "lib", "supabase", ".github"],
    importantFiles: ["package.json", "README.md", "tsconfig.json"],
    pathClassifications: {},
    dependencyEdges: [],
    importedSymbols: {},
    exportedSymbols: {},
    apiBoundaries: ["src/api", "app/api"],
    testLocations: ["tests", "__tests__"],
    configLocations: ["config", ".github", "supabase"],
    generatedLocations: ["dist", "build", "generated"],
    riskConfiguration: {},
    ...overrides,
  };
}

export function extractRepositoryDependencyEdges(filePaths: string[]): RepositoryDependencyEdge[] {
  const unique = Array.from(new Set(filePaths.map((value) => normalizePath(value))));
  const edges: RepositoryDependencyEdge[] = [];

  for (let index = 0; index < unique.length; index += 1) {
    for (let otherIndex = index + 1; otherIndex < unique.length; otherIndex += 1) {
      const left = unique[index];
      const right = unique[otherIndex];
      if (left === right) continue;

      const leftSegments = left.split("/");
      const rightSegments = right.split("/");
      const sharedSegments = leftSegments.filter((segment) => rightSegments.includes(segment));
      const sameStem = fileStem(left) === fileStem(right);

      if (sharedSegments.length > 0 || sameStem || (left.includes("auth") && right.includes("api")) || (left.includes("api") && right.includes("auth"))) {
        const relationship: RepositoryDependencyRelationship = sameStem ? "shared_symbol" : "imports";
        const strength = Math.min(90, 35 + sharedSegments.length * 12 + (sameStem ? 15 : 0));
        const explanation = sameStem
          ? `Both files share the same logical symbol stem (${fileStem(left)}), suggesting a shared dependency surface.`
          : `The repository path structure suggests an import relationship between ${left} and ${right}.`;

        edges.push({ from: left, to: right, relationship, strength, explanation });
      }
    }
  }

  return edges;
}

export function assessBlastRadius(filePath: string, repositoryContext?: SurfaceRepositoryContext): BlastRadiusAssessment {
  const sensitivity = scorePathSensitivity(filePath, repositoryContext);
  const relatedEdges = repositoryContext?.dependencyEdges?.filter((edge) => edge.from === normalizePath(filePath) || edge.to === normalizePath(filePath)) ?? [];
  const dependentCount = relatedEdges.length;

  let score = sensitivity.score;
  if (dependentCount > 0) score += Math.min(28, dependentCount * 8);
  if (normalizePath(filePath).includes("/api/") || normalizePath(filePath).includes("/routes/") || normalizePath(filePath).includes("/shared/")) score += 12;
  if (normalizePath(filePath).includes("index") || normalizePath(filePath).includes("core")) score += 8;

  const signals: RepositoryContextSignal[] = [...sensitivity.signals];
  if (dependentCount > 0) {
    signals.push({ signal: "dependent_edges", contribution: Math.min(28, dependentCount * 8), explanation: `Detected ${dependentCount} repository dependency edges that could widen the blast radius.` });
  }
  if (normalizePath(filePath).includes("/api/") || normalizePath(filePath).includes("/routes/")) {
    signals.push({ signal: "api_boundary", contribution: 12, explanation: "The file sits on an API boundary, so contract changes can affect external callers." });
  }

  const finalScore = Math.max(0, Math.min(100, score));
  let level: BlastRadiusAssessment["level"] = "low";
  if (finalScore >= 80) level = "critical";
  else if (finalScore >= 60) level = "high";
  else if (finalScore >= 35) level = "medium";

  return {
    level,
    score: finalScore,
    affectedFilesEstimate: Math.max(1, dependentCount + 3),
    signals,
  };
}

export function buildChangeInteractionGraph(
  changeUnits: ReadonlyArray<{ id: string; filePath: string; categories?: string[]; signals?: string[] }>,
  repositoryContext?: SurfaceRepositoryContext,
): ChangeInteractionGraph {
  const edges: ChangeInteractionEdge[] = [];
  const size = changeUnits.length;

  for (let left = 0; left < size; left += 1) {
    for (let right = left + 1; right < size; right += 1) {
      const leftUnit = changeUnits[left];
      const rightUnit = changeUnits[right];
      if (!leftUnit || !rightUnit) continue;

      const leftPath = normalizePath(leftUnit.filePath);
      const rightPath = normalizePath(rightUnit.filePath);
      const leftSensitive = scorePathSensitivity(leftUnit.filePath, repositoryContext);
      const rightSensitive = scorePathSensitivity(rightUnit.filePath, repositoryContext);

      const sameFile = leftPath === rightPath;
      const sameDirectory = leftPath.split("/").slice(0, -1).join("/") === rightPath.split("/").slice(0, -1).join("/");
      const sameClassification = leftSensitive.classification === rightSensitive.classification;
      const highRiskOverlap = leftSensitive.score >= 60 && rightSensitive.score >= 60;

      if (sameFile || sameDirectory || sameClassification || highRiskOverlap) {
        const strength = sameFile ? 90 : sameDirectory ? 68 : sameClassification ? 62 : 55;
        const reason = sameFile
          ? "The same file is being touched in multiple related change points."
          : sameDirectory
            ? "Both units affect the same repository subsystem."
            : sameClassification
              ? "Both units touch the same path classification." 
              : "Both units affect high-sensitivity repository surfaces.";

        edges.push({ from: leftUnit.id, to: rightUnit.id, reason, strength });
      }
    }
  }

  return {
    edges,
    summary: {
      relatedPairs: edges.length,
      highRiskClusters: edges.filter((edge) => edge.strength >= 68).length,
    },
  };
}

export function buildValidationEvidence(overrides: Partial<ValidationEvidence> = {}): ValidationEvidence {
  return {
    build: { status: "unknown", details: "No build evidence was supplied." },
    test: { status: "unknown", details: "No test evidence was supplied." },
    lint: { status: "unknown", details: "No lint evidence was supplied." },
    security: { status: "unknown", details: "No security evidence was supplied." },
    dependency: { status: "unknown", details: "No dependency evidence was supplied." },
    deployment: { status: "unknown", details: "No deployment evidence was supplied." },
    ...overrides,
  };
}

export function applyRepositoryContextToAttention(
  baseResult: { rankedFiles: Array<{ path: string; attention: { score: number } }> },
  context: SurfacePullRequestAnalysisInput,
  repositoryContext?: SurfaceRepositoryContext,
  validationEvidence?: Partial<ValidationEvidence>,
): RepositoryAwareAttention & { rankedFiles: Array<{ path: string; attention: { score: number } }> } {
  const dependencyEdges = repositoryContext?.dependencyEdges ?? extractRepositoryDependencyEdges(context.changedFiles.map((file) => file.path));
  const effectiveContext: SurfaceRepositoryContext = {
    repositoryName: context.repository.fullName,
    defaultBranch: context.pullRequest.baseBranch ?? undefined,
    dependencyEdges,
    ...repositoryContext,
  };

  const blastRadius = Object.fromEntries(
    context.changedFiles.map((file) => [file.path, assessBlastRadius(file.path, effectiveContext)]),
  );

  const interactionGraph = buildChangeInteractionGraph(
    context.changedFiles.map((file) => ({ id: file.path, filePath: file.path, categories: [classifyRepositoryPath(file.path).classification], signals: [] })),
    effectiveContext,
  );

  const evidence = buildValidationEvidence(validationEvidence);
  const rankedFiles = baseResult.rankedFiles.map((file) => {
    const radius = blastRadius[file.path] ?? assessBlastRadius(file.path, effectiveContext);
    const interactionBoost = interactionGraph.edges.filter((edge) => edge.from === file.path || edge.to === file.path).length * 6;
    const validationPenalty = evidence.build.status === "failed" || evidence.test.status === "failed" ? 6 : 0;
    const nextScore = Math.min(100, Math.max(0, file.attention.score + Math.round(radius.score / 5) + interactionBoost - validationPenalty));
    return { ...file, attention: { ...file.attention, score: nextScore } };
  });

  const confidence = context.completeness.complete ? 0.9 : 0.72;

  return {
    repositoryContext: effectiveContext,
    blastRadius,
    interactionGraph,
    validationEvidence: evidence,
    confidence,
    rankedFiles,
  };
}
