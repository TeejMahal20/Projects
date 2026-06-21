// ---------------------------------------------------------------------------
// KCC/KPC connection rules. These encode the field's variable semantics so the
// graph stays physically meaningful (build-prompt non-negotiable #2):
//
//   KCC = a process input you SET. A cause, never an effect -> never a target.
//   KPC = a part characteristic you MEASURE. The driven output -> only a KPC
//         may be the driven (target) end of a propagation link.
//   An intermediate KPC is both effect and cause (the multistage idea).
//
// We never infer a variable's kind from its name; kind is declared and these
// checks flag violations (a KCC that appears driven, a KPC with no cause, etc.)
// ---------------------------------------------------------------------------

import { topoOrder } from "./sov";
import { ProcessVariable, PropagationLink, SovModel } from "./types";

export type Severity = "error" | "warning";

export interface ValidationIssue {
  severity: Severity;
  code: string;
  message: string;
  variableId?: string;
  linkId?: string;
}

/** Validate a single proposed link in isolation (used for live edge drawing). */
export function validateLink(
  source: ProcessVariable | undefined,
  target: ProcessVariable | undefined,
): ValidationIssue | null {
  if (!source || !target)
    return { severity: "error", code: "MISSING_ENDPOINT", message: "Link endpoint not found." };
  if (source.id === target.id)
    return { severity: "error", code: "SELF_LOOP", message: "A variable cannot drive itself." };
  if (target.kind === "KCC")
    return {
      severity: "error",
      code: "KCC_DRIVEN",
      message: `${target.tag} is a KCC (a cause you set) and cannot be the driven end of a link. Only a KPC can be driven.`,
    };
  return null;
}

/** Full model validation. Returns every structural issue found. */
export function validateModel(model: SovModel): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const byId = new Map(model.variables.map((v) => [v.id, v]));
  const incoming = new Map<string, PropagationLink[]>();
  const outgoing = new Map<string, PropagationLink[]>();
  for (const v of model.variables) {
    incoming.set(v.id, []);
    outgoing.set(v.id, []);
  }

  for (const link of model.links) {
    const src = byId.get(link.sourceId);
    const tgt = byId.get(link.targetId);
    const linkIssue = validateLink(src, tgt);
    if (linkIssue) {
      issues.push({ ...linkIssue, linkId: link.id });
      continue;
    }
    incoming.get(link.targetId)!.push(link);
    outgoing.get(link.sourceId)!.push(link);
    if (link.coefficient === 0)
      issues.push({
        severity: "warning",
        code: "ZERO_COEFF",
        message: `Link ${src!.tag} -> ${tgt!.tag} has a zero coefficient and carries no variation.`,
        linkId: link.id,
      });
  }

  for (const v of model.variables) {
    if (v.kind === "KCC" && (incoming.get(v.id)?.length ?? 0) > 0)
      issues.push({
        severity: "error",
        code: "KCC_DRIVEN",
        message: `${v.tag} is declared a KCC but has incoming links — a KCC is a cause, never an effect.`,
        variableId: v.id,
      });

    if (v.kind === "KPC" && (incoming.get(v.id)?.length ?? 0) === 0)
      issues.push({
        severity: "warning",
        code: "KPC_NO_CAUSE",
        message: `${v.tag} is a KPC with no cause feeding it. A measured output should have at least one upstream KCC or KPC.`,
        variableId: v.id,
      });

    if (
      v.kind === "KCC" &&
      (outgoing.get(v.id)?.length ?? 0) === 0
    )
      issues.push({
        severity: "warning",
        code: "KCC_DANGLING",
        message: `${v.tag} is a KCC that drives nothing. It will not appear in any propagation or diagnosis.`,
        variableId: v.id,
      });
  }

  try {
    topoOrder(model);
  } catch {
    issues.push({
      severity: "error",
      code: "CYCLE",
      message: "The graph contains a cycle. Variation must flow forward through the line (no feedback loops).",
    });
  }

  return issues;
}

export function hasErrors(issues: ValidationIssue[]): boolean {
  return issues.some((i) => i.severity === "error");
}
