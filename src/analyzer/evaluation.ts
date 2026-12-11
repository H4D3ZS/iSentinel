import { Finding, isCoreFinding } from './models';

export interface ExpectedFinding {
  ruleId: string;
  /** Path relative to the scanned root, or null for app-wide findings. */
  file: string | null;
  line?: number;
  note?: string;
}

export interface MatchResult {
  truePositives: { expected: ExpectedFinding; finding: Finding }[];
  falsePositives: Finding[];
  falseNegatives: ExpectedFinding[];
}

export interface Metrics {
  tp: number;
  fp: number;
  fn: number;
  precision: number | null;
  recall: number | null;
  f1: number | null;
}

/**
 * Matches core findings against hand-written ground truth. A finding matches an expected entry
 * when the rule and file are the same and, if the entry gives a line, the line is the same.
 * Each expected entry can be matched once.
 */
export function matchFindings(findings: Finding[], expected: ExpectedFinding[]): MatchResult {
  const remaining = [...expected];
  const truePositives: MatchResult['truePositives'] = [];
  const falsePositives: Finding[] = [];

  for (const finding of findings.filter(isCoreFinding)) {
    const idx = remaining.findIndex(e =>
      e.ruleId === (finding.ruleId ?? finding.id) &&
      (e.file ?? null) === (finding.file ?? null) &&
      (e.line === undefined || e.line === finding.line)
    );
    if (idx === -1) {
      falsePositives.push(finding);
    } else {
      truePositives.push({ expected: remaining[idx], finding });
      remaining.splice(idx, 1);
    }
  }

  return { truePositives, falsePositives, falseNegatives: remaining };
}

/** Precision = TP / (TP + FP); Recall = TP / (TP + FN); F1 = harmonic mean. null when undefined (0/0). */
export function computeMetrics(tp: number, fp: number, fn: number): Metrics {
  const precision = tp + fp === 0 ? null : tp / (tp + fp);
  const recall = tp + fn === 0 ? null : tp / (tp + fn);
  const f1 = precision === null || recall === null || precision + recall === 0
    ? null
    : (2 * precision * recall) / (precision + recall);
  return { tp, fp, fn, precision, recall, f1 };
}

/** Cohen's kappa for two raters labelling the same items (e.g. "TP"/"FP"). */
export function cohensKappa(rater1: string[], rater2: string[]): number | null {
  const n = rater1.length;
  if (n === 0 || n !== rater2.length) { return null; }
  const labels = [...new Set([...rater1, ...rater2])];
  const observed = rater1.filter((l, i) => l === rater2[i]).length / n;
  const expectedAgreement = labels.reduce((sum, label) => {
    const p1 = rater1.filter(l => l === label).length / n;
    const p2 = rater2.filter(l => l === label).length / n;
    return sum + p1 * p2;
  }, 0);
  if (expectedAgreement === 1) { return 1; }
  return (observed - expectedAgreement) / (1 - expectedAgreement);
}
