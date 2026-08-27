export type AttentionPriority = "low" | "medium" | "high" | "critical";

export type AttentionCategory =
  | "authentication"
  | "authorization"
  | "security"
  | "payments"
  | "database_migration"
  | "destructive_operation"
  | "production_infrastructure"
  | "secrets"
  | "public_api"
  | "shared_middleware"
  | "core_business_logic"
  | "state_management"
  | "concurrency"
  | "external_service"
  | "data_transformation"
  | "dependency"
  | "feature_logic"
  | "validation"
  | "error_handling"
  | "configuration"
  | "performance"
  | "tests"
  | "styling"
  | "documentation"
  | "comments"
  | "formatting"
  | "generated"
  | "snapshot"
  | "rename";

export type TaxonomyRule = {
  category: AttentionCategory;
  priority: AttentionPriority;
  patterns: RegExp[];
  explanation: string;
};

export const ATTENTION_TAXONOMY: readonly TaxonomyRule[] = [
  { category: "authentication", priority: "critical", patterns: [/\bauth(?:entication)?\b/i, /login|logout|session|oauth|jwt/i], explanation: "Authentication-related code was modified." },
  { category: "authorization", priority: "critical", patterns: [/permission|authorize|authorization|access[-_ ]control|rbac/i], explanation: "Authorization or permission logic was modified." },
  { category: "security", priority: "critical", patterns: [/security|csrf|xss|csp|sanitize|encrypt|decrypt|crypto/i], explanation: "Security-sensitive code was modified." },
  { category: "payments", priority: "critical", patterns: [/payment|billing|invoice|checkout|stripe|paypal/i], explanation: "Payment or billing code was modified." },
  { category: "database_migration", priority: "critical", patterns: [/migrations?[/\\]|\.sql$/i], explanation: "A database migration was modified." },
  { category: "destructive_operation", priority: "critical", patterns: [/drop\s+(table|database)|delete[-_ ]all|destroy|purge/i], explanation: "A potentially destructive operation was modified." },
  { category: "production_infrastructure", priority: "critical", patterns: [/\.github[/\\]workflows|terraform|k8s|kubernetes|dockerfile|helm|infra|deployment/i], explanation: "Production infrastructure or deployment configuration was modified." },
  { category: "secrets", priority: "critical", patterns: [/secret|credential|\.env|private[-_ ]key|token/i], explanation: "Secret or credential handling was modified." },
  { category: "public_api", priority: "high", patterns: [/[/\\](api|routes?)[/\\]|openapi|swagger|graphql|rpc/i], explanation: "A public API boundary was modified." },
  { category: "shared_middleware", priority: "high", patterns: [/middleware|interceptor|guard|hook/i], explanation: "Shared middleware or request interception was modified." },
  { category: "core_business_logic", priority: "high", patterns: [/[/\\](core|domain|services?|lib)[/\\]|repository|use[-_ ]case/i], explanation: "Core business logic was modified." },
  { category: "state_management", priority: "high", patterns: [/store|reducer|state|context|atom|mobx|redux/i], explanation: "Shared application state was modified." },
  { category: "concurrency", priority: "high", patterns: [/lock|mutex|queue|worker|transaction|race|concurr/i], explanation: "Concurrency or transaction behavior was modified." },
  { category: "external_service", priority: "high", patterns: [/client|provider|integration|webhook|fetch|axios|http/i], explanation: "An external service integration was modified." },
  { category: "data_transformation", priority: "high", patterns: [/serializer|deserializ|transform|mapper|normalize|schema/i], explanation: "Data transformation or schema handling was modified." },
  { category: "dependency", priority: "high", patterns: [/package\.json|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|requirements\.txt|go\.mod/i], explanation: "A dependency manifest or lockfile was modified." },
  { category: "feature_logic", priority: "medium", patterns: [/[/\\](features?|components?)[/\\]|page|feature/i], explanation: "Feature behavior was modified." },
  { category: "validation", priority: "medium", patterns: [/validat|schema|form|input/i], explanation: "Input validation was modified." },
  { category: "error_handling", priority: "medium", patterns: [/error|exception|catch|retry|fallback/i], explanation: "Error handling was modified." },
  { category: "configuration", priority: "medium", patterns: [/config|\.json$|\.ya?ml$|\.toml$|\.ini$/i], explanation: "Application configuration was modified." },
  { category: "performance", priority: "medium", patterns: [/performance|cache|index|batch|memo|optimi[sz]/i], explanation: "Performance-sensitive code was modified." },
  { category: "tests", priority: "medium", patterns: [/[/\\](test|tests|spec|__tests__)[/\\]|\.(test|spec)\./i], explanation: "Tests were modified." },
  { category: "styling", priority: "low", patterns: [/\.(css|scss|sass|less|styl)$/i], explanation: "Styling-only code was modified." },
  { category: "documentation", priority: "low", patterns: [/readme|docs?[/\\]|\.md$/i], explanation: "Documentation was modified." },
  { category: "comments", priority: "low", patterns: [/comment/i], explanation: "Comment-only content was modified." },
  { category: "formatting", priority: "low", patterns: [/prettier|eslint|format/i], explanation: "Formatting configuration or content was modified." },
  { category: "generated", priority: "low", patterns: [/[/\\](generated|dist|build|coverage)[/\\]|\.generated\./i], explanation: "A generated file was modified." },
  { category: "snapshot", priority: "low", patterns: [/__snapshots__|\.snap$/i], explanation: "A snapshot was modified." },
];

export const PRIORITY_RANK: Record<AttentionPriority, number> = { low: 0, medium: 1, high: 2, critical: 3 };
export const PRIORITY_BASE_POINTS: Record<AttentionPriority, number> = { low: 3, medium: 14, high: 22, critical: 30 };