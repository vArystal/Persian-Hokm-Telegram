const safe = (value) => String(value ?? '-').replace(/[\r\n]/g, ' ').slice(0, 400);
const line = `#${safe('admin')} ${safe('2026-01-01')} | ${safe('report\nforged')} | ${safe(null)} | ${safe('123')} | ${safe('<tag>')} | ${safe('127.0.0.1')} | ${safe(JSON.stringify({ x: '<unsafe>' }))}`;
if (line.includes('\n') || line.length > 1200 || !line.startsWith('#admin ')) throw new Error('report formatting failed');
console.log('report-format: PASS');
