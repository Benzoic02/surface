import type { SurfaceAnalysisFile } from "@/lib/pull-requests/context";

export const DOCUMENTATION_DIFF_TYPES = [
  "docs_copy_edit",
  "docs_formatting",
  "docs_example_update",
  "docs_api_reference",
  "docs_configuration",
  "docs_security_guidance",
  "docs_migration_or_upgrade",
  "docs_behavioral_contract",
  "docs_generated_or_machine_output",
  "docs_mixed_or_ambiguous",
] as const;

export type DocumentationDiffType = (typeof DOCUMENTATION_DIFF_TYPES)[number];
export type DocumentationDecision = "must_review" | "review" | "skim" | "ignore";

export type DocumentationClassification = {
  type: DocumentationDiffType;
  defaultDecision: DocumentationDecision;
  signals: string[];
  evidence: string[];
  relatedImplementationFiles: string[];
  hasMeaningfulSignal: boolean;
  hasContradiction: boolean;
};

type DocumentationFile = Pick<SurfaceAnalysisFile, "path" | "patch" | "additions" | "deletions">;

const SECURITY_TERMS = /\b(auth(?:entication|orization)?|permission|access control|credential|secret|token|encryption|sensitive data|security control)\b/i;
const SECURITY_CONTEXT = /\b(setup|configure|configuration|login|logout|oauth|jwt|session|role|rbac|access|protected|credential|secret|token|permission|allow|deny)\b/i;
const API_TERMS = /\b(api|endpoint|sdk|openapi|swagger|graphql|rpc|parameter|request|response|return value)\b/i;
const CONTRACT_TERMS = /\b(contract|guarantee|rate limit|validation rule|retry|error behavior|compatibility|data format|request\/response|returns?|must|required)\b/i;
const CONFIGURATION_TERMS = /\b(configuration|config|environment variable|\.env|deployment|production|infrastructure|rollback|release procedure|docker|kubernetes|helm|terraform)\b/i;
const MIGRATION_TERMS = /\b(migration|migrate|upgrade|upgrading|breaking change|version|compatibility|rollout|rollback)\b/i;
const DESTRUCTIVE_TERMS = /\b(drop|delete|destroy|purge|overwrite|reset|revoke|destructive)\b/i;
const EXAMPLE_TERMS = /(^|\n)\s*(?:```|\$\s+|npm\s+(?:install|run)|yarn\s+|pnpm\s+|curl\s+|pip\s+install|import\s+|const\s+|function\s+)/i;
const MIXED_EXECUTABLE_TERMS = /(^|\n)\s*(?:name|on|jobs|steps|apiVersion|kind|resources):|(^|\n)\s*(?:export|import|const|let|function)\s+|<script\b|terraform\s*\{|^\s*\[[^\]]+\]/im;

const DESCRIPTION_LIBRARY: Record<DocumentationDiffType, readonly string[]> = {
  docs_copy_edit: [
    "The change updates documentation wording without altering the documented behavior.",
    "This diff is limited to wording and readability improvements.",
    "The documentation language changed, but no behavioral or configuration change was detected.",
    "This update clarifies existing documentation without changing its technical meaning.",
    "The change revises explanatory text without affecting executable behavior.",
    "This is a documentation wording update with no detected runtime impact.",
    "The diff improves clarity in existing documentation without changing the underlying implementation.",
    "This documentation edit changes presentation rather than system behavior.",
  ],
  docs_formatting: [
    "The diff changes documentation formatting without changing its technical content.",
    "This update restructures Markdown presentation without altering documented behavior.",
    "The change is limited to formatting and document structure.",
    "This diff adjusts headings, lists, or Markdown structure without a detected behavior change.",
    "The documentation layout changed while its technical meaning remained unchanged.",
    "This is a presentation-only documentation update.",
    "The change reorganizes documentation structure without modifying implementation guidance.",
    "No behavioral or configuration change was detected in this formatting update.",
  ],
  docs_example_update: [
    "The change updates an example without modifying the corresponding implementation.",
    "This diff revises documentation examples while leaving executable code unchanged.",
    "The example was updated without a detected runtime change in the repository.",
    "This documentation change adjusts sample usage rather than production behavior.",
    "The diff updates a usage example with no corresponding implementation change detected.",
    "This is an example-only documentation update.",
    "The sample code changed, but the repository's executable implementation did not.",
    "The change updates instructional example content without a detected runtime impact.",
  ],
  docs_api_reference: [
    "The API reference was updated without a corresponding implementation change detected.",
    "This diff changes API documentation while the repository behavior remains unchanged.",
    "The documented API contract changed, but no implementation change was detected in this PR.",
    "This update revises endpoint or parameter documentation without detected runtime changes.",
    "The API reference changed without a corresponding code-level behavior change.",
    "This is an API documentation update with no linked implementation change detected.",
    "The diff changes documented API usage rather than executable API behavior.",
    "The API reference changed; Surface found no corresponding behavioral change in the PR.",
  ],
  docs_configuration: [
    "The change updates configuration guidance without changing the configuration itself.",
    "This diff revises environment or deployment documentation without a detected runtime change.",
    "The documented configuration changed, but no corresponding configuration implementation change was detected.",
    "This update changes setup guidance rather than executable configuration.",
    "The documentation describes a configuration change without modifying the configuration source.",
    "This is a configuration-documentation update with no detected runtime impact.",
    "The deployment or environment guidance changed without a matching implementation change.",
    "The diff updates configuration instructions while the underlying configuration remains unchanged.",
  ],
  docs_security_guidance: [
    "The change updates guidance for a security-sensitive workflow.",
    "This documentation change affects how authentication or permissions are described.",
    "The diff changes security-related instructions that may affect how the system is operated.",
    "This update changes documented access or security behavior and warrants a quick verification.",
    "The documentation now describes a security-sensitive workflow differently.",
    "This change affects guidance around credentials, permissions, or protected data.",
    "The diff updates security instructions that should be checked against the current implementation.",
    "This documentation change touches a security-sensitive operational path.",
  ],
  docs_migration_or_upgrade: [
    "The documentation updates migration or upgrade guidance.",
    "This diff changes instructions for moving between versions or system states.",
    "The update changes documented migration steps that may affect deployment or compatibility.",
    "This documentation describes a revised upgrade or migration path.",
    "The change updates compatibility or migration guidance for users of the system.",
    "This diff changes documented upgrade requirements.",
    "The migration guidance changed and should be checked against the current implementation.",
    "This update changes how an upgrade or migration is expected to be performed.",
  ],
  docs_behavioral_contract: [
    "The documented system behavior changed and should be checked against the implementation.",
    "This update changes an externally visible behavior described in the documentation.",
    "The diff revises a documented API or runtime contract.",
    "This documentation change affects how users are expected to interact with the system.",
    "The documented behavior changed and may require consistency with the implementation.",
    "This update changes a documented guarantee, constraint, or runtime behavior.",
    "The documentation now describes different observable system behavior.",
    "This change modifies a behavioral contract rather than documentation presentation alone.",
  ],
  docs_generated_or_machine_output: [
    "The change updates generated documentation without a detected source behavior change.",
    "This diff contains machine-generated reference output rather than manually authored guidance.",
    "The generated documentation changed while no executable source change was detected.",
    "This update refreshes generated reference material without a detected runtime impact.",
    "The change is routine generated documentation output.",
    "The diff updates machine-produced documentation without an identified behavioral anomaly.",
    "This generated reference changed without a corresponding source implementation change.",
    "The documentation output was regenerated; no concrete attention signal was detected.",
  ],
  docs_mixed_or_ambiguous: [
    "The documentation-oriented file contains executable or configuration content and remains on the normal attention path.",
    "This diff mixes documentation with implementation or operational syntax, so documentation-only handling is not sufficient.",
    "The file appears documentation-oriented, but the changed content may affect executable or configuration behavior.",
    "This change includes embedded behavior or configuration that requires normal evidence-based analysis.",
    "The documentation surface contains mixed content; Surface did not apply a documentation-only downgrade.",
    "The diff cannot be safely separated from executable or operational behavior.",
    "This documentation change includes machine-interpreted content that needs the normal attention engine.",
    "The file is documentation-shaped but contains a potentially meaningful non-prose change.",
  ],
};

const DOCUMENTATION_TITLES: Record<DocumentationDiffType, string> = {
  docs_copy_edit: "Documentation wording update",
  docs_formatting: "Documentation formatting update",
  docs_example_update: "Documentation example update",
  docs_api_reference: "API reference update",
  docs_configuration: "Configuration guidance update",
  docs_security_guidance: "Security guidance update",
  docs_migration_or_upgrade: "Migration or upgrade guidance update",
  docs_behavioral_contract: "Behavioral contract documentation update",
  docs_generated_or_machine_output: "Generated documentation update",
  docs_mixed_or_ambiguous: "Mixed documentation and executable change",
};

function normalizedPath(value: string): string {
  return value.replace(/\\/g, "/").toLowerCase();
}

export function isDocumentationPath(filePath: string): boolean {
  const path = normalizedPath(filePath);
  return /(^|\/)(readme(?:\.[^/]+)?|docs?|guides?|examples?)(\/|$)|\.(md|mdx|rst|adoc|txt)$/i.test(path);
}

function changedLines(patch: string | null): { added: string[]; deleted: string[]; all: string[] } {
  const lines = (patch ?? "").split("\n");
  const added = lines.filter((line) => line.startsWith("+") && !line.startsWith("+++" )).map((line) => line.slice(1));
  const deleted = lines.filter((line) => line.startsWith("-") && !line.startsWith("---")).map((line) => line.slice(1));
  return { added, deleted, all: [...added, ...deleted] };
}

function normalizedMarkdownLine(line: string): string {
  return line
    .replace(/^\s{0,3}(?:#{1,6}\s+|[-*+]\s+|>\s+)/, "")
    .replace(/[\*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function isFormattingOnly(patch: string | null): boolean {
  const { added, deleted } = changedLines(patch);
  return added.length > 0
    && added.length === deleted.length
    && added.every((line, index) => normalizedMarkdownLine(line) === normalizedMarkdownLine(deleted[index] ?? ""));
}

function isGeneratedDocumentation(path: string, content: string): boolean {
  return /(^|\/)(generated|build|dist|coverage)(\/|$)|\.generated\.|api-docs|reference-output/i.test(normalizedPath(path))
    || /generated (?:file|documentation)|do not edit|auto[- ]generated|machine[- ]generated/i.test(content);
}

function isMixedDocumentation(content: string): boolean {
  return MIXED_EXECUTABLE_TERMS.test(content);
}

function hasExampleContent(content: string): boolean {
  return EXAMPLE_TERMS.test(content);
}

function hasSecurityGuidance(content: string): boolean {
  return SECURITY_TERMS.test(content) && SECURITY_CONTEXT.test(content) && /\b(?:setup|configure|flow|access|credential|secret|token|permission|role|protected|login|oauth|jwt)\b/i.test(content);
}

function hasConfigurationGuidance(content: string): boolean {
  return CONFIGURATION_TERMS.test(content) && /\b(?:set|configure|deploy|run|production|environment|variable|rollback|release|install|requires?)\b/i.test(content);
}

function hasMigrationGuidance(content: string): boolean {
  return MIGRATION_TERMS.test(content) && /\b(?:from|to|step|run|upgrade|migrate|version|breaking|compatib|rollback|release)\b/i.test(content);
}

function hasBehavioralContract(content: string): boolean {
  return CONTRACT_TERMS.test(content) && (API_TERMS.test(content) || /\b(?:validation|retry|error|rate limit|compatibility|data format|guarantee|returns?)\b/i.test(content));
}

function hasApiReference(content: string, path: string): boolean {
  return API_TERMS.test(content) && /\b(?:api[- ]?reference|endpoint|parameter|sdk|openapi|swagger|graphql|rpc|schema|method)\b/i.test(`${path} ${content}`);
}

function hasOperationalSignal(content: string): boolean {
  return DESTRUCTIVE_TERMS.test(content) || hasConfigurationGuidance(content) || hasSecurityGuidance(content);
}

function relatedImplementationFiles(content: string, files: readonly DocumentationFile[]): string[] {
  const groups = [
    { name: "security", pattern: SECURITY_TERMS, implementation: /auth|session|permission|security|token|oauth|jwt|middleware|policy|role/i },
    { name: "api", pattern: API_TERMS, implementation: /api|route|endpoint|controller|handler|sdk|graphql|rpc/i },
    { name: "configuration", pattern: CONFIGURATION_TERMS, implementation: /config|\.env|deploy|infra|docker|helm|terraform|kubernetes|workflow/i },
    { name: "migration", pattern: MIGRATION_TERMS, implementation: /migration|migrate|schema|database|package\.json|lock|version|upgrade/i },
    { name: "behavior", pattern: CONTRACT_TERMS, implementation: /api|route|service|handler|validation|retry|error|serializer|schema|controller/i },
  ];
  const matchingGroups = groups.filter((group) => group.pattern.test(content));
  return files
    .filter((file) => !isDocumentationPath(file.path))
    .filter((file) => matchingGroups.some((group) => group.implementation.test(`${file.path}\n${file.patch ?? ""}`)))
    .map((file) => file.path)
    .sort();
}

function hasContradiction(type: DocumentationDiffType, content: string, relatedFiles: string[]): boolean {
  if (relatedFiles.length === 0) return false;
  if (!["docs_api_reference", "docs_configuration", "docs_security_guidance", "docs_behavioral_contract", "docs_migration_or_upgrade"].includes(type)) return false;
  return /\b(?:now|no longer|changed|removed|deprecated|instead|must|requires?|allows?|denies?|returns?|breaking|incompatible)\b/i.test(content);
}

export function classifyDocumentationChange(
  file: DocumentationFile,
  changedFiles: readonly DocumentationFile[],
): DocumentationClassification | null {
  if (!isDocumentationPath(file.path)) return null;

  const { added, deleted, all } = changedLines(file.patch);
  const content = `${added.join("\n")}\n${deleted.join("\n")}`;
  const relatedFiles = relatedImplementationFiles(content, changedFiles);
  const signals: string[] = [];
  const evidence: string[] = [];
  let type: DocumentationDiffType;

  if (isGeneratedDocumentation(file.path, content)) {
    type = "docs_generated_or_machine_output";
    signals.push("generated_documentation");
    evidence.push("The documentation path or changed content indicates generated or machine-produced output.");
  } else if (isMixedDocumentation(content)) {
    type = "docs_mixed_or_ambiguous";
    signals.push("embedded_executable_or_configuration");
    evidence.push("The changed documentation content contains executable or machine-interpreted syntax.");
  } else if (hasSecurityGuidance(content)) {
    type = "docs_security_guidance";
    signals.push("security_guidance");
    evidence.push("The change describes a concrete authentication, access, credential, or protected-data workflow.");
  } else if (hasMigrationGuidance(content)) {
    type = "docs_migration_or_upgrade";
    signals.push("migration_or_upgrade_guidance");
    evidence.push("The change describes a version transition, migration step, compatibility requirement, or rollback path.");
  } else if (hasConfigurationGuidance(content)) {
    type = "docs_configuration";
    signals.push("operational_configuration_guidance");
    evidence.push("The change describes environment, deployment, infrastructure, or operational configuration steps.");
  } else if (hasApiReference(content, file.path)) {
    type = "docs_api_reference";
    signals.push("api_reference");
    evidence.push("The changed content describes an endpoint, parameter, request, response, SDK, or API schema.");
  } else if (hasBehavioralContract(content)) {
    type = "docs_behavioral_contract";
    signals.push("behavioral_contract");
    evidence.push("The change describes externally observable validation, error, retry, rate-limit, compatibility, or data-contract behavior.");
  } else if (hasExampleContent(content)) {
    type = "docs_example_update";
    signals.push("code_example");
    evidence.push("The diff changes a command, snippet, sample configuration, or fenced example.");
    if (hasOperationalSignal(content)) signals.push("example_operational_signal");
  } else if (isFormattingOnly(file.patch)) {
    type = "docs_formatting";
    signals.push("formatting_only");
    evidence.push("Added and removed documentation lines retain the same normalized technical content.");
  } else {
    type = "docs_copy_edit";
    signals.push("prose_change");
    evidence.push("The changed lines are documentation prose without a detected operational, contract, security, API, migration, or example signal.");
  }

  if (relatedFiles.length > 0) {
    signals.push("related_implementation_change");
    evidence.push(`Related implementation files changed in this PR: ${relatedFiles.join(", ")}.`);
  }

  const contradiction = hasContradiction(type, content, relatedFiles);
  if (contradiction) {
    signals.push("cross_file_contract_risk");
    evidence.push("The documentation describes a changed or constrained behavior alongside related implementation changes.");
  }

  const defaultDecision: DocumentationDecision = type === "docs_security_guidance" || type === "docs_migration_or_upgrade" || type === "docs_behavioral_contract"
    ? contradiction ? "review" : "skim"
    : type === "docs_configuration"
      ? contradiction ? "review" : "skim"
      : type === "docs_api_reference"
        ? contradiction ? "review" : relatedFiles.length > 0 ? "skim" : "ignore"
        : type === "docs_example_update"
          ? signals.includes("example_operational_signal") || relatedFiles.length > 0 ? "skim" : "ignore"
          : "ignore";

  return {
    type,
    defaultDecision,
    signals: Array.from(new Set(signals)),
    evidence: Array.from(new Set(evidence)),
    relatedImplementationFiles: relatedFiles,
    hasMeaningfulSignal: defaultDecision !== "ignore" || type === "docs_mixed_or_ambiguous",
    hasContradiction: contradiction,
  };
}

function stableIndex(input: string, length: number): number {
  let hash = 0;
  for (const character of input) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return hash % length;
}

export function selectDocumentationDescription(
  classification: Pick<DocumentationClassification, "type" | "signals" | "relatedImplementationFiles">,
  input: { filePath: string; additions: number; deletions: number },
): string {
  const options = DESCRIPTION_LIBRARY[classification.type];
  const key = [classification.type, input.filePath, input.additions, input.deletions, ...classification.signals, ...classification.relatedImplementationFiles].join("|");
  return options[stableIndex(key, options.length)] ?? options[0];
}

export function documentationTitle(type: DocumentationDiffType): string {
  return DOCUMENTATION_TITLES[type];
}

export function documentationHumanQuestion(type: DocumentationDiffType): string {
  if (type === "docs_security_guidance") return "Does this security guidance match the access checks and protected-data handling in the implementation?";
  if (type === "docs_configuration") return "Does this operational guidance match the configuration required by the current deployment?";
  if (type === "docs_migration_or_upgrade") return "Do these migration or upgrade steps match the compatibility and rollout behavior?";
  if (type === "docs_api_reference" || type === "docs_behavioral_contract") return "Does this documented contract match the behavior exposed by the implementation?";
  if (type === "docs_example_update") return "Does this example remain safe and correct for the current implementation?";
  if (type === "docs_mixed_or_ambiguous") return "Which executable or configuration behavior is introduced by this documentation-shaped change?";
  return "Does this documentation change preserve the intended technical meaning?";
}

export function documentationDescriptionLibrary(): Record<DocumentationDiffType, readonly string[]> {
  return DESCRIPTION_LIBRARY;
}
