import { renderMarkdown } from './report.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function latencyChart(r) {
  const rows = r.latency;
  if (!rows.length) return '';
  const max = Math.max(...rows.flatMap((l) => [l.mixnet ?? 0, l.direct ?? 0]), 1);
  const W = 720, left = 210, barH = 14, gap = 26;
  const H = rows.length * (barH * 2 + gap) + 30;
  const x = (ms) => (ms / max) * (W - left - 70);
  let y = 20;
  const parts = [];
  for (const l of rows) {
    const f = r.floors.find((fl) => fl.host === l.host);
    parts.push(`<text x="0" y="${y + barH}" class="lbl">${esc(l.flow)}</text>`);
    const mix = l.mixnet ?? 0;
    parts.push(`<rect x="${left}" y="${y}" width="${x(mix)}" height="${barH}" class="mix"/>`);
    parts.push(`<text x="${left + x(mix) + 6}" y="${y + 11}" class="val">${l.mixnet != null ? l.mixnet + ' ms mixnet' : (l.mixnetRuns ? 'mixnet failed' : 'mixnet not run')}</text>`);
    y += barH + 3;
    const dir = l.direct ?? 0;
    parts.push(`<rect x="${left}" y="${y}" width="${x(dir)}" height="${barH}" class="dir"/>`);
    parts.push(`<text x="${left + x(dir) + 6}" y="${y + 11}" class="val">${l.direct != null ? l.direct + ' ms direct' : 'direct failed'}</text>`);
    if (f?.floorMs) {
      const fx = left + x(f.floorMs);
      parts.push(`<line x1="${fx}" x2="${fx}" y1="${y - barH - 5}" y2="${y + barH + 2}" class="floor"/>`);
      parts.push(`<text x="${fx + 3}" y="${y - barH - 7}" class="floorlbl">floor ${f.floorMs} ms</text>`);
    }
    y += barH + gap;
  }
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Latency per flow">${parts.join('')}</svg>`;
}

function paymentStrip(p) {
  if (!p) return '';
  return `<ol class="steps">${p.steps.map((s) => `<li><span>${esc(s.name)}</span><code>${esc(s.value)}</code></li>`).join('')}</ol>`;
}

// Minimal markdown to HTML for the tables and paragraphs the renderer emits.
function mdToHtml(md) {
  const out = [];
  let table = null;
  const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
  for (const line of md.split('\n')) {
    if (line.startsWith('|')) {
      if (/^\|[-| ]+\|$/.test(line)) continue;
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      if (!table) { table = []; out.push('<table>'); out.push('<tr>' + cells.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr>'); continue; }
      out.push('<tr>' + cells.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>');
      continue;
    }
    if (table) { out.push('</table>'); table = null; }
    if (line.startsWith('## ')) out.push(`<h2>${inline(line.slice(3))}</h2>`);
    else if (line.startsWith('# ')) out.push(`<h1>${inline(line.slice(2))}</h1>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (table) out.push('</table>');
  return out.join('\n');
}

export function renderHtml(r) {
  const status = r.tunnel.ready ? 'tunnel up' : 'tunnel down';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tattle routing report</title>
<style>
body{font:15px/1.5 system-ui,sans-serif;max-width:980px;margin:32px auto;padding:0 16px;color:#1d1d1f;background:#fafaf7}
h1{margin-bottom:4px}h2{margin-top:36px;border-bottom:1px solid #ddd;padding-bottom:4px}
table{border-collapse:collapse;width:100%;font-size:13.5px;margin:12px 0}
th,td{border:1px solid #ddd;padding:5px 7px;text-align:left;vertical-align:top}
th{background:#f0efe9}
code{font-family:ui-monospace,Menlo,monospace;font-size:12.5px}
.badge{display:inline-block;padding:2px 8px;border-radius:10px;font-size:13px;background:${r.tunnel.ready ? '#d8f0d8' : '#f6d6d0'}}
svg{width:100%;height:auto;background:#fff;border:1px solid #e3e2dc}
.lbl{font-size:12px;fill:#333}.val{font-size:11px;fill:#333}
.mix{fill:#3b6ea5}.dir{fill:#c9c4b5}.floor{stroke:#b5341c;stroke-width:1.5;stroke-dasharray:3 2}.floorlbl{font-size:10px;fill:#b5341c}
.steps{padding-left:20px}.steps li{margin:4px 0}.steps span{display:inline-block;min-width:190px;color:#555}
</style></head><body>
<p class="badge">${status}</p>
${mdToHtml(renderMarkdown(r)).replace('<h2>5. One payment, step by step</h2>', `<h2>Latency against the light floor</h2>${latencyChart(r)}<h2>5. One payment, step by step</h2>${paymentStrip(r.payment)}`)}
</body></html>`;
}
