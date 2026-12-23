import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const file = resolve('src/ResidentBillingStatementPage.tsx');
let content = readFileSync(file, 'utf8');
const once = (needle, replacement, title) => {
  const matches = content.split(needle).length - 1;
  if (matches !== 1) throw Error(title + ': expected one anchor, found ' + matches + '. Nothing changed.');
  content = content.replace(needle, replacement);
};
if (content.includes("downloadResidentStatementDirectPdf")) {
  console.log('Direct-download integration already installed.');
  process.exit(0);
}
if (!content.includes("downloadResidentStatementPdf(statement, session)")) {
  throw Error('Print-tab action not found; no files changed.');
}
once(
  "import { downloadResidentStatementPdf } from './residentStatementPdfExport';",
  "import { downloadResidentStatementDirectPdf } from './residentStatementDirectPdf';",
  'PDF import',
);
once(
  "  const [receiptFailed, setReceiptFailed] = useState(false);",
  "  const [receiptFailed, setReceiptFailed] = useState(false);\n" +
  "  const [statementDownloadPending, setStatementDownloadPending] = useState(false);\n" +
  "  const [statementDownloadError, setStatementDownloadError] = useState(false);",
  'PDF download state',
);
once(
  "  function changeMonth(offset: number) {",
  "  async function downloadStatement() {\n" +
  "    if (!session || !statement || loading || failed || statementDownloadPending ||\n" +
  "        statement.billingPeriod !== billingPeriod) return;\n" +
  "    setStatementDownloadPending(true);\n" +
  "    setStatementDownloadError(false);\n" +
  "    try {\n" +
  "      await downloadResidentStatementDirectPdf(statement, session);\n" +
  "    } catch {\n" +
  "      setStatementDownloadError(true);\n" +
  "    } finally {\n" +
  "      setStatementDownloadPending(false);\n" +
  "    }\n" +
  "  }\n\n" +
  "  function changeMonth(offset: number) {",
  'download handler',
);
once(
  "  function changeMonth(offset: number) {\n    receiptRequestId.current += 1;",
  "  function changeMonth(offset: number) {\n    setStatementDownloadError(false);\n    receiptRequestId.current += 1;",
  'month reset',
);
once(
  "              onClick={() => {\n                if (!downloadResidentStatementPdf(statement, session)) {\n                  window.alert('Allow pop-ups for Hominode to print or save your statement.');\n                }\n              }}\n            >Download Statement PDF</button>",
  "              disabled={statementDownloadPending}\n" +
  "              onClick={() => void downloadStatement()}\n" +
  "            >{statementDownloadPending ? 'Generating PDF…' : 'Download Statement PDF'}</button>",
  'button',
);
once(
  "      </header>\n\n      <section className=\"resident-statement-period\"",
  "      </header>\n" +
  "      {statementDownloadError && <p role=\"alert\">Statement download failed. Please try again.</p>}\n\n" +
  "      <section className=\"resident-statement-period\"",
  'download error',
);
writeFileSync(file, content);
console.log('Direct PDF download integrated without overwriting other edits.');
