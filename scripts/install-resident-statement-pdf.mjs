import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Safe local merge: never overwrite files; validate every existing anchor first.
const root = process.cwd();
const pageFile = resolve(root, 'src/ResidentBillingStatementPage.tsx');
const testFile = resolve(root, 'src/test/ResidentBillingStatementPage.test.tsx');
const styleFile = resolve(root, 'src/styles.css');
let page = readFileSync(pageFile, 'utf8');
let test = readFileSync(testFile, 'utf8');
let css = readFileSync(styleFile, 'utf8');

function swap(text, before, after, name) {
  const count = text.split(before).length - 1;
  if (count !== 1) throw Error(name + ': anchor count ' + count + '. No files changed. Share the local diff for a safe merge.');
  return text.replace(before, after);
}

if (page.includes('downloadResidentStatementPdf')) {
  console.log('PDF action already installed; no changes.');
  process.exit(0);
}

page = swap(page,
  "import { formatInrMinorUnits, type Session } from './models';",
  "import { formatInrMinorUnits, type Session } from './models';\nimport { downloadResidentStatementPdf } from './residentStatementPdfExport';",
  'import',
);

page = swap(page,
  '          <p>Billing and payment activity for your account.</p>\n        </div>\n      </header>',
  '          <p>Billing and payment activity for your account.</p>\n' +
  '        </div>\n' +
  '        {hasResidentSession && session && statement && !loading && !failed &&\n' +
  '          statement.billingPeriod === billingPeriod && (\n' +
  '            <button type="button" className="resident-statement-export"\n' +
  '              onClick={() => {\n' +
  '                if (!downloadResidentStatementPdf(statement, session)) {\n' +
  "                  window.alert('Allow pop-ups for Hominode to print or save your statement.');\n" +
  '                }\n' +
  '              }}\n' +
  '            >Download Statement PDF</button>\n' +
  '          )}\n' +
  '      </header>',
  'header',
);

const oldTest = [
"it('has no PDF or CSV export controls', async () => {",
"  renderPage(async (_session, period) => statement(period));",
"  await screen.findByRole('heading', { name: 'Statement Summary' });",
"",
"  expect(screen.queryByRole('button', { name: /PDF|CSV/i })).not.toBeInTheDocument();",
"  expect(screen.queryByRole('link', { name: /PDF|CSV/i })).not.toBeInTheDocument();",
"});",
].join('\n');
const newTest = [
"it('shows the PDF action only when the selected monthly statement is loaded', async () => {",
"  renderPage(async (_session, period) => statement(period));",
"  await screen.findByRole('heading', { name: 'Statement Summary' });",
"  expect(screen.getByRole('button', { name: 'Download Statement PDF' })).toBeInTheDocument();",
"  expect(screen.queryByRole('button', { name: /CSV/i })).not.toBeInTheDocument();",
"  fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));",
"  expect(screen.queryByRole('button', { name: 'Download Statement PDF' })).not.toBeInTheDocument();",
"  await screen.findByRole('heading', { name: 'Statement Summary' });",
"  expect(screen.getByRole('button', { name: 'Download Statement PDF' })).toBeInTheDocument();",
"});",
].join('\n');
test = swap(test, oldTest, newTest, 'statement button test');

if (!css.includes('/* Statement PDF export action */')) {
  css += '\n' + [
    '/* Statement PDF export action */',
    '.resident-statement-header{display:flex;align-items:center;justify-content:space-between;gap:18px}',
    '.resident-statement-export{flex:0 0 auto;min-height:42px;padding:10px 16px;border:1px solid #173c66;border-radius:10px;background:#173c66;color:#fff;font:inherit;font-size:12px;font-weight:750;cursor:pointer}',
    '.resident-statement-export:hover{background:#265785}',
    '.resident-statement-export:focus-visible{outline:3px solid #83b5ee;outline-offset:2px}',
    '@media(max-width:760px){.resident-statement-header{align-items:stretch;flex-direction:column}.resident-statement-export{width:fit-content}}',
  ].join('\n') + '\n';
}

// All replacements validated before writing anything.
writeFileSync(pageFile, page);
writeFileSync(testFile, test);
writeFileSync(styleFile, css);
console.log('Installed statement PDF action; all existing local edits preserved.');
