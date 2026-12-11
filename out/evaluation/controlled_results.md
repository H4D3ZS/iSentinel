# iSentinel controlled evaluation

Generated 2026-11-25T19:47:10.032Z by `scripts/run_thesis_evaluation.js`.

Ground truth: `fixtures/ground_truth.json` (written by hand from the fixture files).
Only the six core categories are counted. A finding is a true positive when its rule and
file (and line, when given) match a ground-truth entry; all other findings are false positives.

## Per fixture

| Fixture | Mode | TP | FP | FN | Precision | Recall | F1 | Scan time |
|---|---|---|---|---|---|---|---|---|
| VulnApp.ipa | Release | 15 | 0 | 0 | 100.0% | 100.0% | 1.000 | 31 ms |
| SafeApp.ipa | Release | 0 | 0 | 0 | n/a | n/a | n/a | 13 ms |
| VulnSource.zip | Release | 44 | 0 | 0 | 100.0% | 100.0% | 1.000 | 72 ms |
| VulnApp.apk | Release | 16 | 0 | 0 | 100.0% | 100.0% | 1.000 | 11 ms |
| SafeApp.apk | Release | 0 | 0 | 0 | n/a | n/a | n/a | 7 ms |
| **Overall** | | **75** | **0** | **0** | **100.0%** | **100.0%** | **1.000** | |

## Per rule

| Rule | TP | FP | FN | Precision | Recall |
|---|---|---|---|---|---|
| AC-001 | 2 | 0 | 0 | 100.0% | 100.0% |
| AC-002 | 2 | 0 | 0 | 100.0% | 100.0% |
| AC-003 | 1 | 0 | 0 | 100.0% | 100.0% |
| AC-004 | 4 | 0 | 0 | 100.0% | 100.0% |
| API-001 | 3 | 0 | 0 | 100.0% | 100.0% |
| API-002 | 3 | 0 | 0 | 100.0% | 100.0% |
| API-003 | 3 | 0 | 0 | 100.0% | 100.0% |
| API-004 | 1 | 0 | 0 | 100.0% | 100.0% |
| API-005 | 1 | 0 | 0 | 100.0% | 100.0% |
| API-006 | 3 | 0 | 0 | 100.0% | 100.0% |
| API-007 | 2 | 0 | 0 | 100.0% | 100.0% |
| API-010 | 1 | 0 | 0 | 100.0% | 100.0% |
| API-013 | 2 | 0 | 0 | 100.0% | 100.0% |
| API-014 | 4 | 0 | 0 | 100.0% | 100.0% |
| API-015 | 2 | 0 | 0 | 100.0% | 100.0% |
| API-016 | 1 | 0 | 0 | 100.0% | 100.0% |
| AUTH-001 | 2 | 0 | 0 | 100.0% | 100.0% |
| AUTH-002 | 2 | 0 | 0 | 100.0% | 100.0% |
| AUTH-003 | 1 | 0 | 0 | 100.0% | 100.0% |
| HS-001 | 3 | 0 | 0 | 100.0% | 100.0% |
| HS-002 | 2 | 0 | 0 | 100.0% | 100.0% |
| HS-003 | 2 | 0 | 0 | 100.0% | 100.0% |
| HS-004 | 1 | 0 | 0 | 100.0% | 100.0% |
| HS-005 | 2 | 0 | 0 | 100.0% | 100.0% |
| HS-007 | 2 | 0 | 0 | 100.0% | 100.0% |
| HS-008 | 2 | 0 | 0 | 100.0% | 100.0% |
| IS-001 | 1 | 0 | 0 | 100.0% | 100.0% |
| IS-002 | 2 | 0 | 0 | 100.0% | 100.0% |
| IS-003 | 2 | 0 | 0 | 100.0% | 100.0% |
| IS-004 | 1 | 0 | 0 | 100.0% | 100.0% |
| IS-005 | 2 | 0 | 0 | 100.0% | 100.0% |
| IS-006 | 2 | 0 | 0 | 100.0% | 100.0% |
| IS-007 | 1 | 0 | 0 | 100.0% | 100.0% |
| IS-008 | 1 | 0 | 0 | 100.0% | 100.0% |
| IS-009 | 1 | 0 | 0 | 100.0% | 100.0% |
| IS-010 | 1 | 0 | 0 | 100.0% | 100.0% |
| WV-001 | 1 | 0 | 0 | 100.0% | 100.0% |
| WV-002 | 1 | 0 | 0 | 100.0% | 100.0% |
| WV-003 | 1 | 0 | 0 | 100.0% | 100.0% |
| WV-004 | 1 | 0 | 0 | 100.0% | 100.0% |
| WV-005 | 1 | 0 | 0 | 100.0% | 100.0% |
| WV-006 | 1 | 0 | 0 | 100.0% | 100.0% |
| WV-007 | 1 | 0 | 0 | 100.0% | 100.0% |

## Errors

None.

> These fixtures are small and were written by the same team that wrote the rules, so perfect
> scores here show the rules work as designed, not that they generalise. Report them together with
> the intentionally vulnerable apps and the real-world precision study.
