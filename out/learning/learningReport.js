"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEARNING_DISCLAIMER = void 0;
exports.learningReportJson = learningReportJson;
exports.learningReportCsv = learningReportCsv;
exports.escapeHtml = escapeHtml;
exports.learningReportHtml = learningReportHtml;
exports.learningHtmlDocument = learningHtmlDocument;
/**
 * Learning Performance Summary for reports. Kept separate from the detection metrics of a scan:
 * learning results describe the student's practice, not the security of any application.
 */
const models_1 = require("../analyzer/models");
const gamification_1 = require("./gamification");
exports.LEARNING_DISCLAIMER = 'Learning results describe practice in iSentinel only. Points, levels and completed challenges do not certify the security of any application; use the scan results and a security review for that.';
const score = (r) => r ? `${r.score}/${r.total}` : '';
function learningReportJson(summary) {
    return {
        section: 'Learning Performance Summary',
        disclaimer: exports.LEARNING_DISCLAIMER,
        gamificationVersion: gamification_1.GAMIFICATION_VERSION,
        learnerId: summary.learnerId,
        points: summary.points,
        level: summary.level,
        completedChallenges: summary.completedChallenges,
        totalChallenges: summary.totalChallenges,
        attempts: summary.attempts,
        failedAttempts: summary.failedAttempts,
        topics: summary.topics,
        practiceAreas: summary.practiceAreas,
        achievements: summary.achievements.filter(a => a.earnedAt).map(a => ({ id: a.id, title: a.title, earnedAt: a.earnedAt })),
        pretest: summary.pretest ?? null,
        posttest: summary.posttest ?? null,
        questionnaire: summary.questionnaire ?? null
    };
}
/** RFC 4180 field: quoted when it contains a comma, quote, CR or LF; quotes are doubled. */
function csvField(value) {
    const s = String(value);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
/** Rows "section,key,value", CRLF line endings. */
function learningReportCsv(summary) {
    const rows = [
        ['summary', 'learner', summary.learnerId],
        ['summary', 'points', summary.points],
        ['summary', 'level', `${summary.level.level} ${summary.level.name}`],
        ['summary', 'completed_challenges', `${summary.completedChallenges}/${summary.totalChallenges}`],
        ['summary', 'gamification_version', gamification_1.GAMIFICATION_VERSION],
        ['attempts', 'total', summary.attempts],
        ['attempts', 'failed', summary.failedAttempts]
    ];
    for (const t of summary.topics) {
        rows.push(['topic', `${t.topic}.completed`, `${t.completed}/${t.total}`]);
        rows.push(['topic', `${t.topic}.points`, t.points]);
        rows.push(['topic', `${t.topic}.failed_attempts`, t.failedAttempts]);
    }
    rows.push(['practice', 'areas', summary.practiceAreas.join('; ')]);
    for (const a of summary.achievements.filter(x => x.earnedAt)) {
        rows.push(['achievement', a.id, a.earnedAt]);
    }
    for (const [name, r] of [['pretest', summary.pretest], ['posttest', summary.posttest]]) {
        if (!r) {
            continue;
        }
        rows.push([name, 'score', score(r)]);
        rows.push([name, 'version', r.version]);
        for (const t of models_1.SECURITY_TOPICS) {
            rows.push([name, t, `${r.byTopic[t].correct}/${r.byTopic[t].total}`]);
        }
    }
    if (summary.questionnaire) {
        for (const [id, v] of Object.entries(summary.questionnaire.ratings)) {
            rows.push(['questionnaire', id, v]);
        }
        rows.push(['questionnaire', 'comment', summary.questionnaire.comment]);
    }
    rows.push(['note', 'disclaimer', exports.LEARNING_DISCLAIMER]);
    return ['section,key,value', ...rows.map(r => r.map(csvField).join(','))].join('\r\n') + '\r\n';
}
function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
}
/** HTML fragment (no inline styles); the host page styles the lr- classes. */
function learningReportHtml(summary) {
    const e = escapeHtml;
    const topicRows = summary.topics.map(t => `<tr><th scope="row">${e(t.label)}</th><td>${e(t.completed)}/${e(t.total)}</td><td>${e(t.points)}</td><td>${e(t.failedAttempts)}</td></tr>`).join('');
    const earned = summary.achievements.filter(a => a.earnedAt);
    const achievements = earned.length
        ? `<ul class="lr-achievements">${earned.map(a => `<li><strong>${e(a.title)}</strong> <span class="lr-muted">${e(a.description)}</span></li>`).join('')}</ul>`
        : '<p class="lr-muted">No achievements yet.</p>';
    const practice = summary.practiceAreas.length
        ? `<p class="lr-practice">Areas requiring further practice: ${summary.practiceAreas.map(t => e(models_1.TOPIC_LABELS[t])).join(', ')}</p>`
        : '';
    const tests = summary.pretest || summary.posttest
        ? `<dl class="lr-tests"><dt>Pre-test</dt><dd>${e(score(summary.pretest) || 'not taken')}</dd><dt>Post-test</dt><dd>${e(score(summary.posttest) || 'not taken')}</dd></dl>`
        : '';
    return [
        '<section class="lr-summary">',
        '<h2 class="lr-title">Learning Performance Summary</h2>',
        `<p class="lr-disclaimer">${e(exports.LEARNING_DISCLAIMER)}</p>`,
        `<dl class="lr-overview"><dt>Learner</dt><dd>${e(summary.learnerId)}</dd><dt>Points</dt><dd>${e(summary.points)}</dd>`,
        `<dt>Level</dt><dd>${e(summary.level.level)} · ${e(summary.level.name)}</dd>`,
        `<dt>Challenges completed</dt><dd>${e(summary.completedChallenges)}/${e(summary.totalChallenges)}</dd>`,
        `<dt>Attempts</dt><dd>${e(summary.attempts)} (${e(summary.failedAttempts)} not passed)</dd></dl>`,
        `<table class="lr-topics"><thead><tr><th scope="col">Topic</th><th scope="col">Completed</th><th scope="col">Points</th><th scope="col">Failed attempts</th></tr></thead><tbody>${topicRows}</tbody></table>`,
        practice,
        `<h3 class="lr-subtitle">Achievements</h3>${achievements}`,
        tests,
        '</section>'
    ].join('\n');
}
/** Standalone, print-friendly HTML document around learningReportHtml (no scripts). */
function learningHtmlDocument(summary, now = new Date()) {
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>iSentinel Learning Report - ${escapeHtml(summary.learnerId)}</title>
<style>
body { font: 14px/1.5 system-ui, sans-serif; color: #1f2328; background: #fff; max-width: 860px; margin: 24px auto; padding: 0 16px; }
table { border-collapse: collapse; width: 100%; margin: 12px 0; }
th, td { border: 1px solid #d0d7de; padding: 6px 8px; text-align: left; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; }
dt { font-weight: 600; }
.lr-muted, .meta { color: #59636e; }
.lr-disclaimer { border-left: 3px solid #9a6700; padding-left: 8px; }
@media print { body { margin: 0; } }
</style></head><body>
<h1>iSentinel Learning Report</h1>
<p class="meta">Participant code: ${escapeHtml(summary.learnerId)} · Generated ${escapeHtml(now.toLocaleString())}</p>
${learningReportHtml(summary)}
</body></html>`;
}
//# sourceMappingURL=learningReport.js.map