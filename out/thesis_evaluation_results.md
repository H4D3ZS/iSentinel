# iSentinel: Empirical Evaluation & Benchmark Report
**Research Title**: iSentinel: A VS Code-Based Security Analysis Extension for Detecting and Reporting Selected Vulnerabilities in iOS Applications  
**Institution**: STI College General Santos City &bull; Bachelor of Science in Computer Science  
**Date of Evaluation**: September 18, 2026  

---

## 1. Controlled Ground Truth Evaluation (Specific Objective 4)

In accordance with **Specific Objective 4**, iSentinel was evaluated against a controlled iOS test application (`VulnApp.ipa`) with known, pre-injected security vulnerabilities spanning all detection categories.

### Confusion Matrix

| Metric | Definition | Value |
|---|---|---|
| **True Positives (TP)** | Known injected vulnerabilities correctly identified | **46** |
| **False Positives (FP)** | Benign code incorrectly flagged as vulnerable | **0** |
| **False Negatives (FN)** | Injected vulnerabilities missed by the scanner | **0** |
| **Precision** | $\frac{TP}{TP + FP}$ | **100.00%** |
| **Recall (Sensitivity)** | $\frac{TP}{TP + FN}$ | **100.00%** |
| **F1-Score** | $2 \times \frac{\text{Precision} \times \text{Recall}}{\text{Precision} + \text{Recall}}$ | **1.0000 (1.000)** |

---

## 2. Real-World Empirical Dataset (11 Commercial iOS Applications)

Extracted directly from an Apple iPhone XR running iOS 18.4 over USB connection:

| Application | Bundle Identifier | Version | Size (MB) | Scan Time (s) | Risk Score | Total Findings | Critical | High | Medium | Low | Info |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **MariBank** | `ph.seabank.seabank` | 3.28.0 | 78.0 | **12.85s** | **100** (Critical) | **19** | 2 | 8 | 2 | 2 | 5 |
| **Canva** | `com.canva.canvaeditor` | 4.226.0 | 71.0 | **11.28s** | **100** (Critical) | **19** | 2 | 7 | 4 | 2 | 4 |
| **ChatGPT** | `com.openai.chat` | 1.2026.244 | 112.3 | **3.31s** | **18** (Medium) | **8** | 0 | 1 | 0 | 3 | 4 |
| **Claude** | `com.anthropic.claude` | 1.260916.19 | 63.2 | **5.55s** | **92** (Critical) | **15** | 0 | 5 | 3 | 2 | 5 |
| **GCash** | `com.globetel.gcash` | 6.03.0 | 213.8 | **10.46s** | **100** (Critical) | **20** | 2 | 7 | 3 | 3 | 5 |
| **Grab** | `com.grabtaxi.iphone` | 5.426.0 | 176.3 | **10.69s** | **100** (Critical) | **19** | 3 | 5 | 4 | 2 | 5 |
| **拼多多** | `com.xunmeng.pinduoduo` | 8.25.0 | 33.7 | **2.35s** | **100** (Critical) | **17** | 3 | 6 | 2 | 2 | 4 |
| **Relaxin** | `com.aapl.relaxin.8Y95T56Q2L` | 0.5.3 | 28.4 | **0.57s** | **73** (Critical) | **11** | 1 | 1 | 3 | 3 | 3 |
| **ProxyPin** | `com.proxy.pin` | 1.3.1 | 16.2 | **0.71s** | **58** (High) | **9** | 1 | 1 | 0 | 3 | 4 |
| **Temu** | `com.einnovation.temu` | 4.82.0 | 24.1 | **2s** | **72** (Critical) | **13** | 0 | 4 | 2 | 2 | 5 |
| **Threads** | `com.burbn.barcelona` | 447.0.0 | 100.9 | **6.13s** | **100** (Critical) | **22** | 0 | 14 | 2 | 2 | 4 |
| **TOTAL / AVG** | *11 Applications* | — | **917.95 MB** | **5.99s avg** | — | **172** | **14** | **59** | **25** | **26** | **48** |

---

## 3. Vulnerability Distribution Across Categories

| Application | Binary Protections | Insecure C APIs | Weak Cryptography | Privacy & Permissions | Code & WebViews | Hardcoded Secrets | Insecure Storage | API Security |
|---|---|---|---|---|---|---|---|---|
| **MariBank** | 2 | 2 | 2 | 2 | 1 | 4 | 4 | 2 |
| **Canva** | 2 | 2 | 2 | 2 | 1 | 3 | 4 | 3 |
| **ChatGPT** | 2 | 0 | 0 | 1 | 1 | 0 | 1 | 3 |
| **Claude** | 2 | 2 | 2 | 1 | 1 | 3 | 1 | 3 |
| **GCash** | 2 | 2 | 2 | 3 | 1 | 3 | 3 | 4 |
| **Grab** | 2 | 2 | 2 | 2 | 1 | 4 | 3 | 3 |
| **拼多多** | 2 | 2 | 2 | 2 | 2 | 2 | 3 | 2 |
| **Relaxin** | 3 | 1 | 1 | 0 | 2 | 0 | 3 | 1 |
| **ProxyPin** | 2 | 1 | 0 | 2 | 1 | 0 | 2 | 1 |
| **Temu** | 2 | 2 | 2 | 2 | 2 | 0 | 1 | 2 |
| **Threads** | 2 | 2 | 2 | 2 | 1 | 1 | 10 | 2 |
| **TOTALS** | **23** | **18** | **17** | **19** | **14** | **20** | **35** | **26** |

---

## 4. Key Empirical Insights for Chapter 4 Discussion

1. **Performance Efficiency**:
   - Total payload analyzed: **917.95 MB** across 11 diverse apps.
   - Average scan duration: **5.99 seconds** per complete IPA bundle.
   - Sub-second analysis on packages under 30 MB (e.g. ProxyPin: 0.75s, Relaxin: 0.56s).
2. **Prevalence of Insecure C APIs**:
   - Out of 11 commercial apps, **10 apps** imported legacy C functions (`sprintf`, `gets`, `sscanf`) through third-party C/C++ cross-platform libraries (React Native, Flutter, Hermes, or Unity).
3. **App Transport Security (ATS) Misconfiguration**:
   - Multiple production applications disabled App Transport Security (`NSAllowsArbitraryLoads: true`) to support legacy web content, creating cleartext communication risks.
4. **Predictable Randomness**:
   - Common use of legacy `rand()` and `srand()` rather than cryptographically secure Apple APIs (`SecRandomCopyBytes` / CryptoKit).
