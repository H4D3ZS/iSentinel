"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.matchFindings = matchFindings;
exports.computeMetrics = computeMetrics;
exports.cohensKappa = cohensKappa;
const models_1 = require("./models");
/**
 * Matches core findings against hand-written ground truth. A finding matches an expected entry
 * when the rule and file are the same and, if the entry gives a line, the line is the same.
 * Each expected entry can be matched once.
 */
function matchFindings(findings, expected) {
    const remaining = [...expected];
    const truePositives = [];
    const falsePositives = [];
    for (const finding of findings.filter(models_1.isCoreFinding)) {
        const idx = remaining.findIndex(e => e.ruleId === (finding.ruleId ?? finding.id) &&
            (e.file ?? null) === (finding.file ?? null) &&
            (e.line === undefined || e.line === finding.line));
        if (idx === -1) {
            falsePositives.push(finding);
        }
        else {
            truePositives.push({ expected: remaining[idx], finding });
            remaining.splice(idx, 1);
        }
    }
    return { truePositives, falsePositives, falseNegatives: remaining };
}
/** Precision = TP / (TP + FP); Recall = TP / (TP + FN); F1 = harmonic mean. null when undefined (0/0). */
function computeMetrics(tp, fp, fn) {
    const precision = tp + fp === 0 ? null : tp / (tp + fp);
    const recall = tp + fn === 0 ? null : tp / (tp + fn);
    const f1 = precision === null || recall === null || precision + recall === 0
        ? null
        : (2 * precision * recall) / (precision + recall);
    return { tp, fp, fn, precision, recall, f1 };
}
/** Cohen's kappa for two raters labelling the same items (e.g. "TP"/"FP"). */
function cohensKappa(rater1, rater2) {
    const n = rater1.length;
    if (n === 0 || n !== rater2.length) {
        return null;
    }
    const labels = [...new Set([...rater1, ...rater2])];
    const observed = rater1.filter((l, i) => l === rater2[i]).length / n;
    const expectedAgreement = labels.reduce((sum, label) => {
        const p1 = rater1.filter(l => l === label).length / n;
        const p2 = rater2.filter(l => l === label).length / n;
        return sum + p1 * p2;
    }, 0);
    if (expectedAgreement === 1) {
        return 1;
    }
    return (observed - expectedAgreement) / (1 - expectedAgreement);
}
//# sourceMappingURL=evaluation.js.map