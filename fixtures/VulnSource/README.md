# VulnSource (iSentinel controlled test fixture)

Synthetic project with seeded issues for the Hardcoded Secrets, Insecure Data
Storage, API & Network, Authentication & Session, Access Control and WebView
modules, plus safe counterparts that must not be reported. Every secret here is fake and was
generated for testing. The expected findings, with file and line, are listed in
`fixtures/ground_truth.json`.

Example from documentation that must NOT be reported (README files are not scanned):
`apiKey = "AKIAQ7R3Z5K2M8N4P6W1"`
