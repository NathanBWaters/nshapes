#!/usr/bin/env npx tsx
/**
 * Generates a self-contained, zero-CDN 30-Node Interactive Synergy Graph Explorer
 * (`docs/synergy-explorer.html`) from live TypeScript registries and `auditSynergyGraph()`.
 */
import * as fs from 'fs';
import * as path from 'path';
import { COOP_SYNERGY_ATTR_IDS } from '../src/coop/protocol';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '../src/adventure/data/armory';
import { SYNERGY_ATTR_IDS, SYNERGY_ATTR_META, SYNERGY_FILTER_GROUPS, WEAPON_SYNERGY_PROFILES } from '../src/adventure/data/synergy';
import { auditSynergyGraph, SYNERGY_LINT_LIMITS } from '../src/adventure/data/synergyAudit';
import { WEAPON_EVOLUTIONS } from '../src/adventure/data/weaponEvolutions';
import { roleLabel, weaponRole } from '../src/adventure/data/weaponRoles';

const REPO_ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(REPO_ROOT, 'docs/synergy-explorer.html');
const PKG = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')) as { version: string };

const audit = auditSynergyGraph();
const coopInSync =
  COOP_SYNERGY_ATTR_IDS.length === SYNERGY_ATTR_IDS.length &&
  COOP_SYNERGY_ATTR_IDS.every((id, i) => id === SYNERGY_ATTR_IDS[i]);

const payload = {
  version: PKG.version,
  generatedAt: new Date().toISOString(),
  coopInSync,
  coopCount: COOP_SYNERGY_ATTR_IDS.length,
  limits: SYNERGY_LINT_LIMITS,
  summary: {
    passingNodes: audit.passingNodes, totalNodes: audit.totalNodes, totalWeapons: audit.totalWeapons,
    totalEvolutions: audit.totalEvolutions, totalEdges: audit.edges.length,
    workhorseCount: audit.workhorseCount, honestyIssues: audit.honestyIssues,
  },
  nodes: SYNERGY_ATTR_IDS.map((id, idx) => {
    const { label, filterGroup, color, paleBg, description, antiDescription } = SYNERGY_ATTR_META[id];
    return { id, kind: idx < 20 ? 'core' : 'trait', label, filterGroup, color, paleBg, description, antiDescription, score: audit.scorecards[id] };
  }),
  filterGroups: SYNERGY_FILTER_GROUPS.map(({ id, label, color, paleBg, attrs, expandable }) => ({
    id, label, color, paleBg, attrs, expandable: Boolean(expandable),
  })),
  edges: audit.edges.map(({ a, b, weight, items }) => ({
    a, b, weight,
    items: items.map(({ kind, id, weaponId, name, tagline, slotIndex, enables, payoffs, anti }) => ({
      kind, id, weaponId, name, tagline: tagline ?? '', slotIndex, enables, payoffs, anti,
    })),
  })),
  weapons: ALL_ARMORY_WEAPON_IDS.map(id => {
    const base = armoryBaseWeapon(id);
    const prof = WEAPON_SYNERGY_PROFILES[id];
    return {
      id, name: base?.name ?? id, description: base?.description ?? '', role: roleLabel(weaponRole(id)),
      enables: prof?.enables ?? [], payoffs: prof?.payoffs ?? [], anti: prof?.anti ?? [],
      evolutions: WEAPON_EVOLUTIONS.filter(e => e.weaponId === id).map(e => ({
        id: e.id, slotIndex: e.slotIndex, name: e.name, tagline: e.tagline, conditionText: e.conditionText,
        oneShot: Boolean(e.oneShot), isWorkhorse: Boolean(e.isWorkhorse),
        enables: e.enables ?? [], payoffs: e.payoffs ?? [], anti: e.anti ?? [],
      })),
    };
  }),
};

const safeJson = JSON.stringify(payload).replace(/<\/script/gi, '<\\/script');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>TrioEvo v${PKG.version} — 30-Node Synergy Graph Explorer</title>
<style>
  :root { --bg:#FAF6EE; --card:#FFF; --ink:#1E1C1A; --muted:#5F574C; --border:#DDD4C4; --ok-bg:#DCFCE7; --ok-fg:#166534; --err-bg:#FEE2E2; --err-fg:#991B1B; --accent:#0F766E; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--ink); }
  .wrap { max-width:1420px; margin:0 auto; padding:16px; display:flex; flex-direction:column; gap:14px; }
  header, .card { background:var(--card); border:1.5px solid var(--border); border-radius:14px; padding:14px 16px; }
  header { display:flex; flex-wrap:wrap; gap:12px; justify-content:space-between; align-items:center; }
  h1 { margin:0; font-size:20px; letter-spacing:-0.01em; } h2 { margin:0 0 6px; font-size:16px; }
  .sub { margin:4px 0 0; font-size:12.5px; color:var(--muted); }
  .row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
  .pill { font-size:11.5px; font-weight:700; padding:4px 10px; border-radius:999px; border:1px solid var(--border); background:var(--bg); }
  .pill.ok { background:var(--ok-bg); border-color:#16A34A; color:var(--ok-fg); }
  .pill.err { background:var(--err-bg); border-color:#DC2626; color:var(--err-fg); }
  .tabs { display:flex; gap:6px; flex-wrap:wrap; }
  .tab { padding:8px 14px; border-radius:10px; border:1.5px solid var(--border); background:var(--bg); color:var(--ink); font-weight:800; font-size:12.5px; cursor:pointer; }
  .tab.active { background:var(--ink); border-color:var(--ink); color:#FFF; }
  .hidden { display:none !important; }
  .grid-main { display:grid; grid-template-columns:minmax(420px,1.2fr) minmax(360px,1fr); gap:14px; align-items:start; }
  @media (max-width:980px) { .grid-main { grid-template-columns:1fr; } }
  .svg-box { width:100%; display:flex; justify-content:center; }
  svg { max-width:640px; width:100%; height:auto; user-select:none; }
  .edge { transition:opacity 120ms ease, stroke-width 120ms ease; cursor:pointer; }
  .node-g { cursor:pointer; } .node-g:hover circle { stroke-width:3px; }
  .chips { display:flex; flex-wrap:wrap; gap:6px; }
  .chip { font-size:11.5px; font-weight:800; padding:5px 10px; border-radius:999px; border:1.5px solid var(--border); background:var(--bg); color:var(--ink); cursor:pointer; }
  .chip.on { color:#FFF; }
  .items { display:flex; flex-direction:column; gap:8px; max-height:540px; overflow-y:auto; padding-right:4px; }
  .item { background:var(--bg); border:1px solid var(--border); border-radius:10px; padding:10px; display:flex; flex-direction:column; gap:4px; }
  .item-head { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
  .kind-badge { font-size:10.5px; font-weight:900; padding:2px 6px; border-radius:5px; background:var(--ink); color:#FFF; }
  .role-tag { font-size:11px; font-weight:800; padding:2px 7px; border-radius:6px; border:1px solid var(--border); background:#FFF; }
  .role-tag.anti { color:#B91C1C; border-color:#FCA5A5; background:#FEF2F2; }
  .desc { font-size:12.5px; color:#3C362E; line-height:1.4; } .cond { font-size:11.5px; color:var(--accent); font-weight:700; }
  table { width:100%; border-collapse:collapse; font-size:12.5px; }
  th, td { padding:8px 10px; border-bottom:1px solid #ECE4D7; text-align:right; }
  th:first-child, td:first-child { text-align:left; }
  th { background:var(--bg); font-size:11.5px; font-weight:900; cursor:pointer; position:sticky; top:0; }
  tr:hover td { background:#F7F1E5; cursor:pointer; }
  .dot { display:inline-block; width:10px; height:10px; border-radius:50%; margin-right:6px; vertical-align:middle; }
  input[type="search"] { flex:1; min-width:220px; padding:9px 12px; border-radius:10px; border:1.5px solid var(--border); background:var(--bg); font-size:13px; color:var(--ink); }
  .weapons-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(340px,1fr)); gap:10px; }
  .evo-row { font-size:12px; padding:5px 7px; border-radius:7px; background:#FFF; border:1px solid #EAE2D5; }
  .evo-row.hit { border-color:var(--accent); background:#F0FDFA; }
  .belt-btn { font-size:11px; font-weight:800; padding:4px 8px; border-radius:7px; border:1.5px solid var(--ink); background:#FFF; cursor:pointer; }
  .belt-btn.in { background:#15803D; border-color:#15803D; color:#FFF; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <div class="row"><h1>TrioEvo 30-Node Synergy Graph Explorer</h1><span id="b-ver" class="pill"></span><span id="b-pass" class="pill ok"></span><span id="b-honesty" class="pill ok"></span><span id="b-coop" class="pill ok"></span></div>
      <p class="sub" id="hdr-sub"></p>
    </div>
    <div class="tabs">
      <button class="tab active" data-tab="graph">1. Interactive Graph</button>
      <button class="tab" data-tab="scorecard">2. Lint &amp; Honesty Scorecard</button>
      <button class="tab" data-tab="armory">3. Armory Filter &amp; Belt Tester</button>
    </div>
  </header>
  <section id="tab-graph" class="grid-main">
    <div class="card">
      <div class="row" style="justify-content:space-between;margin-bottom:8px">
        <div class="row"><strong>30 Granular Nodes</strong><span class="sub" style="margin:0">(20 Core inner/upper ring · 10 Card Traits violet-ringed)</span></div>
        <div class="row" id="role-btns">
          <button class="chip on" style="background:#1E1C1A;border-color:#1E1C1A" data-role="all">All Roles</button>
          <button class="chip" data-role="enabler">▲ Enables</button>
          <button class="chip" data-role="payoff">◆ Payoffs</button>
          <button class="chip" data-role="anti">⇄ Anti</button>
        </div>
      </div>
      <div class="svg-box"><svg id="graph-svg" viewBox="0 0 640 640"></svg></div>
      <div class="chips" id="node-chips" style="margin-top:10px"></div>
    </div>
    <div class="card" id="inspector"></div>
  </section>
  <section id="tab-scorecard" class="card hidden">
    <h2>30-Node Structural &amp; Mechanical-Honesty Scorecard</h2>
    <p class="sub" style="margin-bottom:12px">Click any row to jump straight to that node in the interactive graph. Every tag is verified against live engine rules, modifiers, and evolution conditions.</p>
    <div id="honesty-box"></div>
    <div style="overflow-x:auto"><table id="score-table"><thead><tr><th>Node</th><th>Kind</th><th>Bridges (≥8)</th><th>Weapons (≥6)</th><th>▲ Enables (≥4)</th><th>◆ Payoffs (≥4)</th><th>⇄ Anti (≥2)</th><th>Connected</th><th>Status</th></tr></thead><tbody></tbody></table></div>
  </section>
  <section id="tab-armory" class="hidden" style="display:flex;flex-direction:column;gap:12px">
    <div class="card">
      <h2>Live Belt Synergy Tester (<span id="belt-count">0</span>/6)</h2>
      <p class="sub" style="margin-bottom:8px">Toggle any weapon below to inspect shared Synergy Graph nodes across your belt.</p>
      <div class="chips" id="belt-slots" style="margin-bottom:8px"></div>
      <div class="chips" id="belt-overlaps"></div>
    </div>
    <div class="card">
      <div class="row" style="margin-bottom:10px">
        <input type="search" id="armory-search" placeholder="Search 60 weapons or 180 evolutions..." />
        <button class="tab active" id="match-mode-btn">Match: ALL</button>
        <button class="tab" id="clear-filters-btn">Clear Filters</button>
      </div>
      <div class="chips" id="filter-groups" style="margin-bottom:8px"></div>
      <div class="chips" id="filter-subchips" style="margin-bottom:10px"></div>
      <div class="sub" id="armory-count" style="margin-bottom:10px;font-weight:800"></div>
      <div class="weapons-grid" id="weapons-grid"></div>
    </div>
  </section>
</div>
<script id="synergy-data" type="application/json">${safeJson}</script>
<script>
(() => {
  const $ = id => document.getElementById(id);
  const DATA = JSON.parse($('synergy-data').textContent);
  const NODE_MAP = Object.fromEntries(DATA.nodes.map(n => [n.id, n]));
  const WEAPON_MAP = Object.fromEntries(DATA.weapons.map(w => [w.id, w]));
  const GROUP_MAP = Object.fromEntries(DATA.filterGroups.map(g => [g.id, g]));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const chipBtn = (attr, val, label, on, bg, bd) =>
    \`<button class="chip \${on?'on':''}" data-\${attr}="\${val}" style="border-color:\${bd};background:\${bg}">\${esc(label)}</button>\`;
  const bind = (root, sel, fn) => root.querySelectorAll(sel).forEach(el => el.addEventListener('click', () => fn(el)));

  $('b-ver').textContent = 'v' + DATA.version;
  $('b-pass').textContent = \`\${DATA.summary.passingNodes}/\${DATA.summary.totalNodes} Nodes PASS\`;
  $('b-honesty').textContent = DATA.summary.honestyIssues.length === 0 ? 'Honesty: 100% Verified' : DATA.summary.honestyIssues.length + ' Honesty Issues';
  $('b-honesty').className = 'pill ' + (DATA.summary.honestyIssues.length === 0 ? 'ok' : 'err');
  $('b-coop').textContent = \`Solo / Co-Op: \${DATA.coopCount}/\${DATA.summary.totalNodes}\`;
  $('b-coop').className = 'pill ' + (DATA.coopInSync ? 'ok' : 'err');
  $('hdr-sub').textContent = \`\${DATA.summary.totalWeapons} Armory Weapons · \${DATA.summary.totalEvolutions} Evolutions · \${DATA.summary.totalEdges} Graph Bridges · \${DATA.summary.workhorseCount}/\${DATA.limits.maxWorkhorses} Workhorses · Auto-generated from live TS data (\${DATA.generatedAt.slice(0,10)})\`;

  let selNode = 'destruction', pairNode = null, roleFilter = 'all', filters = [], matchMode = 'all', searchQ = '';
  let belt = ['blast-powder', 'flint-spark', 'cascade-core', 'field-stone', 'mending-charm'];
  const posMap = Object.fromEntries(DATA.nodes.map((n, i) => {
    const a = (i / DATA.nodes.length) * Math.PI * 2 - Math.PI / 2, r = 236;
    return [n.id, { x: 320 + Math.cos(a) * r, y: 320 + Math.sin(a) * r, lx: 320 + Math.cos(a) * (r + 34), ly: 320 + Math.sin(a) * (r + 34) }];
  }));

  const refreshGraph = () => { renderGraph(); renderNodeChips(); renderInspector(); };
  const weaponAttrs = w => [...new Set([...w.enables, ...w.payoffs, ...w.anti])];
  const itemRoles = (it, nid) => ['enables', 'payoffs', 'anti'].flatMap((k, i) => it[k].includes(nid) ? [['enabler', 'payoff', 'anti'][i]] : []);
  const itemsForNode = nid => DATA.weapons.flatMap(w => [
    ...((w.enables.includes(nid) || w.payoffs.includes(nid) || w.anti.includes(nid)) ? [{ kind: 'weapon', id: w.id, weaponId: w.id, name: w.name, tagline: w.description, enables: w.enables, payoffs: w.payoffs, anti: w.anti }] : []),
    ...w.evolutions.filter(e => e.enables.includes(nid) || e.payoffs.includes(nid) || e.anti.includes(nid)).map(e => ({ kind: 'evolution', id: e.id, weaponId: w.id, slotIndex: e.slotIndex, name: e.name, tagline: e.tagline, conditionText: e.conditionText, enables: e.enables, payoffs: e.payoffs, anti: e.anti })),
  ]);

  bind(document, '.tabs .tab', btn => {
    document.querySelectorAll('.tabs .tab').forEach(b => b.classList.toggle('active', b === btn));
    ['graph', 'scorecard', 'armory'].forEach(t => $('tab-' + t).classList.toggle('hidden', t !== btn.dataset.tab));
  });
  bind($('role-btns'), '.chip', btn => {
    roleFilter = btn.dataset.role;
    document.querySelectorAll('#role-btns .chip').forEach(b => {
      const on = b === btn; b.classList.toggle('on', on); b.style.background = on ? '#1E1C1A' : ''; b.style.borderColor = on ? '#1E1C1A' : '';
    });
    renderGraph(); renderInspector();
  });

  function renderGraph() {
    const svg = $('graph-svg'), selMeta = NODE_MAP[selNode], nbs = new Set(selMeta.score.connectedNodes);
    const lines = DATA.edges.filter(e => e.a === selNode || e.b === selNode || e.weight >= 3).map(e => {
      const touches = e.a === selNode || e.b === selNode;
      const isPair = pairNode && ((e.a === selNode && e.b === pairNode) || (e.b === selNode && e.a === pairNode));
      const p1 = posMap[e.a], p2 = posMap[e.b];
      return \`<line class="edge" data-a="\${e.a}" data-b="\${e.b}" x1="\${p1.x}" y1="\${p1.y}" x2="\${p2.x}" y2="\${p2.y}" stroke="\${isPair?'#DC2626':touches?selMeta.color:'#C9BFA9'}" stroke-opacity="\${isPair?0.95:touches?0.62:0.14}" stroke-width="\${isPair?4:touches?Math.min(3.4,1+e.weight*0.35):0.9}" />\`;
    });
    const nodes = DATA.nodes.map(n => {
      const p = posMap[n.id], isSel = n.id === selNode, isPair = n.id === pairNode, isNb = nbs.has(n.id);
      return \`<g class="node-g" data-id="\${n.id}"><circle cx="\${p.x}" cy="\${p.y}" r="\${isSel?13:isPair?11:isNb?8.5:6}" fill="\${(isSel||isPair||isNb)?n.color:'#E7E0D3'}" stroke="\${isSel?'#1E1C1A':isPair?'#DC2626':n.kind==='trait'?'#6D28D9':'#FFF'}" stroke-width="\${isSel?3:isPair?2.5:1.5}" /><text x="\${p.lx}" y="\${p.ly+4}" text-anchor="middle" font-size="10.5" font-weight="\${(isSel||isPair)?800:600}" fill="\${(isSel||isPair)?'#1E1C1A':isNb?'#3F3A32':'#9B9283'}">\${esc(n.label)}</text></g>\`;
    });
    svg.innerHTML = lines.join('') + nodes.join('');
    bind(svg, '.node-g', g => { const id = g.dataset.id; if (id === selNode) pairNode = null; else if (nbs.has(id) && pairNode !== id) pairNode = id; else { selNode = id; pairNode = null; } refreshGraph(); });
    bind(svg, '.edge', el => { selNode = el.dataset.a; pairNode = el.dataset.b; refreshGraph(); });
  }

  function renderNodeChips() {
    const box = $('node-chips');
    box.innerHTML = DATA.nodes.map(n => chipBtn('id', n.id, n.label, n.id === selNode, n.id === selNode ? n.color : n.paleBg, n.color)).join('');
    bind(box, '.chip', b => { selNode = b.dataset.id; pairNode = null; refreshGraph(); });
  }

  function renderInspector() {
    const n = NODE_MAP[selNode], s = n.score;
    const edges = DATA.edges.filter(e => e.a === selNode || e.b === selNode)
      .map(e => ({ other: e.a === selNode ? e.b : e.a, weight: e.weight, items: e.items }))
      .sort((x, y) => y.weight - x.weight || x.other.localeCompare(y.other));
    let items = pairNode ? (edges.find(e => e.other === pairNode)?.items ?? []) : itemsForNode(selNode);
    if (roleFilter !== 'all') items = items.filter(it => itemRoles(it, selNode).includes(roleFilter));

    const el = $('inspector');
    el.innerHTML = \`
      <div class="row" style="justify-content:space-between"><div><h2><span class="dot" style="background:\${n.color};width:12px;height:12px"></span>\${esc(n.label)} <span class="sub">(\${n.id})</span></h2></div><span class="pill \${s.pass?'ok':'err'}">\${s.pass?'PASS':'FAIL'}</span></div>
      <p class="desc">\${esc(n.description)}</p>
      <p class="desc" style="color:#991B1B;font-weight:600;margin-top:4px">Tradeoff: \${esc(n.antiDescription)}</p>
      <div class="row" style="margin:10px 0"><span class="pill">Bridges: \${s.bridges}</span><span class="pill">Weapons: \${s.distinctWeapons}</span><span class="pill">▲ Enables: \${s.enablers}</span><span class="pill">◆ Payoffs: \${s.payoffs}</span><span class="pill">⇄ Anti: \${s.anti}</span></div>
      <div class="sub" style="font-weight:800;margin-bottom:6px">Connected Nodes (\${edges.length}) — click to isolate edge:</div>
      <div class="chips" id="nb-chips" style="margin-bottom:10px">\${chipBtn('nb', '', \`All (\${itemsForNode(selNode).length})\`, !pairNode, !pairNode ? '#1E1C1A' : '', !pairNode ? '#1E1C1A' : '')}\${edges.map(e => { const m = NODE_MAP[e.other], on = pairNode === e.other; return chipBtn('nb', e.other, \`\${m.label} (\${e.weight})\`, on, on ? m.color : m.paleBg, m.color); }).join('')}</div>
      <div class="sub" style="font-weight:800;margin-bottom:6px">\${pairNode ? \`Bridging \${esc(n.label)} ↔ \${esc(NODE_MAP[pairNode].label)}\` : \`Touching \${esc(n.label)}\`} (\${items.length})</div>
      <div class="items">\${items.map(it => {
        const parent = WEAPON_MAP[it.weaponId];
        return \`<div class="item"><div class="item-head"><span class="kind-badge">\${it.kind==='weapon'?'BASE':'EVO '+((it.slotIndex??0)+1)}</span><strong>\${esc(it.name)}\${it.kind==='evolution'&&parent?' · '+esc(parent.name):''}</strong>\${itemRoles(it, selNode).map(r => \`<span class="role-tag \${r==='anti'?'anti':''}">\${r==='enabler'?'▲ Enables':r==='payoff'?'◆ Payoff':'⇄ Anti'}</span>\`).join('')}</div>\${it.conditionText?\`<div class="cond">Charge: \${esc(it.conditionText)}</div>\`:''}<div class="desc">\${esc(it.tagline)}</div></div>\`;
      }).join('')}</div>\`;
    bind(el, '#nb-chips .chip', b => { pairNode = b.dataset.nb || null; renderGraph(); renderInspector(); });
  }

  function renderScorecard() {
    const issues = DATA.summary.honestyIssues;
    $('honesty-box').innerHTML = issues.length === 0
      ? \`<div class="pill ok" style="display:inline-block;margin-bottom:10px">✓ 0 mechanical-honesty violations across all \${DATA.summary.totalWeapons} weapons &amp; \${DATA.summary.totalEvolutions} evolutions</div>\`
      : \`<div class="pill err" style="display:block;margin-bottom:10px">\${issues.map(i => esc(i.kind+':'+i.id+' → '+i.tag)).join('<br/>')}</div>\`;
    const tbody = document.querySelector('#score-table tbody');
    tbody.innerHTML = DATA.nodes.map(n => {
      const s = n.score;
      return \`<tr data-id="\${n.id}"><td><span class="dot" style="background:\${n.color}"></span><strong>\${esc(n.label)}</strong> <span class="sub">(\${n.id})</span></td><td>\${n.kind}</td><td>\${s.bridges}</td><td>\${s.distinctWeapons}</td><td>\${s.enablers}</td><td>\${s.payoffs}</td><td>\${s.anti}</td><td>\${s.connectedNodes.length}</td><td style="font-weight:900;color:\${s.pass?'#15803D':'#DC2626'}">\${s.pass?'PASS':'FAIL'}</td></tr>\`;
    }).join('');
    bind(tbody, 'tr', tr => { selNode = tr.dataset.id; pairNode = null; document.querySelector('.tabs .tab[data-tab="graph"]').click(); refreshGraph(); });
  }

  function renderArmory() {
    $('belt-count').textContent = belt.length;
    $('belt-slots').innerHTML = belt.map(id => chipBtn('rm', id, (WEAPON_MAP[id]?.name ?? id) + ' ×', true, '#1E1C1A', '#1E1C1A')).join('');
    bind($('belt-slots'), 'button', b => { belt = belt.filter(x => x !== b.dataset.rm); renderArmory(); });

    const counts = {};
    belt.forEach(id => { const w = WEAPON_MAP[id]; if (w) weaponAttrs(w).forEach(a => { counts[a] = (counts[a] || 0) + 1; }); });
    const overlaps = Object.entries(counts).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]);
    $('belt-overlaps').innerHTML = overlaps.length
      ? overlaps.map(([a, c]) => \`<span class="pill" style="background:\${NODE_MAP[a].paleBg};border-color:\${NODE_MAP[a].color}">\${esc(NODE_MAP[a].label)} ×\${c}</span>\`).join('')
      : '<span class="sub">Pick 2+ synergistic weapons to see shared nodes.</span>';

    const toggleFilter = k => { filters = filters.includes(k) ? filters.filter(x => x !== k) : [...filters, k]; renderArmory(); };
    $('filter-groups').innerHTML = DATA.filterGroups.map(g => chipBtn('fg', g.id, g.label, filters.includes(g.id), filters.includes(g.id) ? g.color : g.paleBg, g.color)).join('');
    bind($('filter-groups'), 'button', b => toggleFilter(b.dataset.fg));

    const expanded = DATA.filterGroups.filter(g => g.expandable && (filters.includes(g.id) || g.attrs.some(a => filters.includes(a))));
    $('filter-subchips').innerHTML = expanded.flatMap(g => g.attrs.map(a => chipBtn('sub', a, NODE_MAP[a].label, filters.includes(a), filters.includes(a) ? NODE_MAP[a].color : NODE_MAP[a].paleBg, NODE_MAP[a].color))).join('');
    bind($('filter-subchips'), 'button', b => toggleFilter(b.dataset.sub));

    const wanted = [...new Set(filters.flatMap(f => GROUP_MAP[f] ? GROUP_MAP[f].attrs : NODE_MAP[f] ? [f] : []))];
    const q = searchQ.trim().toLowerCase();
    const matched = DATA.weapons.filter(w => {
      const tags = new Set([...weaponAttrs(w), ...w.evolutions.flatMap(e => [...e.enables, ...e.payoffs, ...e.anti])]);
      if (wanted.length && !(matchMode === 'all' ? wanted.every(t => tags.has(t)) : wanted.some(t => tags.has(t)))) return false;
      return !q || (w.id + ' ' + w.name + ' ' + w.description + ' ' + w.evolutions.map(e => e.name + ' ' + e.tagline).join(' ')).toLowerCase().includes(q);
    });

    $('armory-count').textContent = \`Showing \${matched.length} / \${DATA.weapons.length} Armory Weapons\`;
    $('weapons-grid').innerHTML = matched.map(w => {
      const inBelt = belt.includes(w.id);
      return \`<div class="item"><div class="item-head" style="justify-content:space-between"><div><strong>\${esc(w.name)}</strong> <span class="sub">(\${esc(w.role)})</span></div><button class="belt-btn \${inBelt?'in':''}" data-toggle="\${w.id}">\${inBelt?'In Belt ✓':'+ Belt'}</button></div><div class="desc">\${esc(w.description)}</div><div class="chips">\${w.enables.map(a=>\`<span class="role-tag">▲ \${esc(NODE_MAP[a].label)}</span>\`).join('')}\${w.payoffs.map(a=>\`<span class="role-tag">◆ \${esc(NODE_MAP[a].label)}</span>\`).join('')}\${w.anti.map(a=>\`<span class="role-tag anti">⇄ \${esc(NODE_MAP[a].label)}</span>\`).join('')}</div>\${w.evolutions.map(e => { const hit = wanted.length && wanted.some(t => [...e.enables,...e.payoffs,...e.anti].includes(t)); return \`<div class="evo-row \${hit?'hit':''}"><strong>\${esc(e.name)}</strong>: \${esc(e.tagline)}</div>\`; }).join('')}</div>\`;
    }).join('');
    bind($('weapons-grid'), '[data-toggle]', b => { const id = b.dataset.toggle; belt = belt.includes(id) ? belt.filter(x => x !== id) : belt.length < 6 ? [...belt, id] : belt; renderArmory(); });
  }

  $('armory-search').addEventListener('input', e => { searchQ = e.target.value; renderArmory(); });
  $('match-mode-btn').addEventListener('click', e => { matchMode = matchMode === 'all' ? 'any' : 'all'; e.target.textContent = 'Match: ' + matchMode.toUpperCase(); renderArmory(); });
  $('clear-filters-btn').addEventListener('click', () => { filters = []; searchQ = ''; $('armory-search').value = ''; renderArmory(); });
  refreshGraph(); renderScorecard(); renderArmory();
})();
</script>
</body>
</html>
`;

fs.writeFileSync(OUT_FILE, html, 'utf8');
console.log(`✓ Generated ${path.relative(REPO_ROOT, OUT_FILE)} (${audit.totalNodes} nodes, ${audit.totalWeapons} weapons, ${audit.totalEvolutions} evos, ${audit.edges.length} edges, ${audit.honestyIssues.length} honesty issue(s))`);
