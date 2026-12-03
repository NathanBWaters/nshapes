#!/usr/bin/env npx tsx
/**
 * Generates a self-contained, zero-CDN 30-Node Interactive Synergy Graph Explorer
 * (`docs/synergy-explorer.html`) directly from the live TypeScript registries and
 * `auditSynergyGraph()`.
 *
 * Usage:
 *   npm run synergy:explorer
 */
import * as fs from 'fs';
import * as path from 'path';
import { COOP_SYNERGY_ATTR_IDS } from '../src/coop/protocol';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '../src/adventure/data/armory';
import {
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_META,
  SYNERGY_FILTER_GROUPS,
  WEAPON_SYNERGY_PROFILES,
} from '../src/adventure/data/synergy';
import { auditSynergyGraph, SYNERGY_LINT_LIMITS } from '../src/adventure/data/synergyAudit';
import { WEAPON_EVOLUTIONS } from '../src/adventure/data/weaponEvolutions';
import { roleLabel, weaponRole } from '../src/adventure/data/weaponRoles';

const REPO_ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(REPO_ROOT, 'docs/synergy-explorer.html');
const PKG = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')) as { version: string };

const audit = auditSynergyGraph();
const coopInSync =
  COOP_SYNERGY_ATTR_IDS.length === SYNERGY_ATTR_IDS.length &&
  COOP_SYNERGY_ATTR_IDS.every((id, idx) => id === SYNERGY_ATTR_IDS[idx]);

const payload = {
  version: PKG.version,
  generatedAt: new Date().toISOString(),
  coopInSync,
  coopCount: COOP_SYNERGY_ATTR_IDS.length,
  limits: SYNERGY_LINT_LIMITS,
  summary: {
    passingNodes: audit.passingNodes,
    totalNodes: audit.totalNodes,
    totalWeapons: audit.totalWeapons,
    totalEvolutions: audit.totalEvolutions,
    totalEdges: audit.edges.length,
    workhorseCount: audit.workhorseCount,
    honestyIssues: audit.honestyIssues,
  },
  nodes: SYNERGY_ATTR_IDS.map((id, idx) => {
    const meta = SYNERGY_ATTR_META[id];
    const score = audit.scorecards[id];
    return {
      id,
      kind: idx < 20 ? 'core' : 'trait',
      label: meta.label,
      filterGroup: meta.filterGroup,
      color: meta.color,
      paleBg: meta.paleBg,
      description: meta.description,
      antiDescription: meta.antiDescription,
      score,
    };
  }),
  filterGroups: SYNERGY_FILTER_GROUPS.map(g => ({
    id: g.id,
    label: g.label,
    color: g.color,
    paleBg: g.paleBg,
    attrs: g.attrs,
    expandable: Boolean(g.expandable),
  })),
  edges: audit.edges.map(e => ({
    a: e.a,
    b: e.b,
    weight: e.weight,
    items: e.items.map(it => ({
      kind: it.kind,
      id: it.id,
      weaponId: it.weaponId,
      name: it.name,
      tagline: it.tagline ?? '',
      slotIndex: it.slotIndex,
      enables: it.enables,
      payoffs: it.payoffs,
      anti: it.anti,
    })),
  })),
  weapons: ALL_ARMORY_WEAPON_IDS.map(id => {
    const base = armoryBaseWeapon(id);
    const prof = WEAPON_SYNERGY_PROFILES[id];
    const roleId = weaponRole(id);
    const evos = WEAPON_EVOLUTIONS.filter(e => e.weaponId === id).map(e => ({
      id: e.id,
      slotIndex: e.slotIndex,
      name: e.name,
      tagline: e.tagline,
      conditionText: e.conditionText,
      oneShot: Boolean(e.oneShot),
      isWorkhorse: Boolean(e.isWorkhorse),
      enables: e.enables ?? [],
      payoffs: e.payoffs ?? [],
      anti: e.anti ?? [],
    }));
    return {
      id,
      name: base?.name ?? id,
      description: base?.description ?? '',
      role: roleLabel(roleId),
      enables: prof?.enables ?? [],
      payoffs: prof?.payoffs ?? [],
      anti: prof?.anti ?? [],
      evolutions: evos,
    };
  }),
};

const safeJson = JSON.stringify(payload).replace(/<\/script/gi, '<\\/script');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>NShapes v${PKG.version} — 30-Node Synergy Graph Explorer</title>
<style>
  :root {
    --bg: #FAF6EE; --card: #FFFFFF; --ink: #1E1C1A; --muted: #5F574C;
    --border: #DDD4C4; --ok-bg: #DCFCE7; --ok-fg: #166534;
    --err-bg: #FEE2E2; --err-fg: #991B1B; --accent: #0F766E;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--ink); }
  .wrap { max-width: 1420px; margin: 0 auto; padding: 16px; display: flex; flex-direction: column; gap: 14px; }
  header, .card { background: var(--card); border: 1.5px solid var(--border); border-radius: 14px; padding: 14px 16px; }
  header { display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; align-items: center; }
  h1 { margin: 0; font-size: 20px; letter-spacing: -0.01em; }
  h2 { margin: 0 0 6px; font-size: 16px; }
  .sub { margin: 4px 0 0; font-size: 12.5px; color: var(--muted); }
  .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .pill { font-size: 11.5px; font-weight: 700; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--border); background: var(--bg); }
  .pill.ok { background: var(--ok-bg); border-color: #16A34A; color: var(--ok-fg); }
  .pill.err { background: var(--err-bg); border-color: #DC2626; color: var(--err-fg); }
  .tabs { display: flex; gap: 6px; flex-wrap: wrap; }
  .tab { padding: 8px 14px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--bg); color: var(--ink); font-weight: 800; font-size: 12.5px; cursor: pointer; }
  .tab.active { background: var(--ink); border-color: var(--ink); color: #FFF; }
  .hidden { display: none !important; }
  .grid-main { display: grid; grid-template-columns: minmax(420px, 1.2fr) minmax(360px, 1fr); gap: 14px; align-items: start; }
  @media (max-width: 980px) { .grid-main { grid-template-columns: 1fr; } }
  .svg-box { width: 100%; display: flex; justify-content: center; }
  svg { max-width: 640px; width: 100%; height: auto; user-select: none; }
  .edge { transition: opacity 120ms ease, stroke-width 120ms ease; cursor: pointer; }
  .node-g { cursor: pointer; }
  .node-g:hover circle { stroke-width: 3px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { font-size: 11.5px; font-weight: 800; padding: 5px 10px; border-radius: 999px; border: 1.5px solid var(--border); background: var(--bg); color: var(--ink); cursor: pointer; }
  .chip.on { color: #FFF; }
  .items { display: flex; flex-direction: column; gap: 8px; max-height: 540px; overflow-y: auto; padding-right: 4px; }
  .item { background: var(--bg); border: 1px solid var(--border); border-radius: 10px; padding: 10px; display: flex; flex-direction: column; gap: 4px; }
  .item-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .kind-badge { font-size: 10.5px; font-weight: 900; padding: 2px 6px; border-radius: 5px; background: var(--ink); color: #FFF; }
  .role-tag { font-size: 11px; font-weight: 800; padding: 2px 7px; border-radius: 6px; border: 1px solid var(--border); background: #FFF; }
  .role-tag.anti { color: #B91C1C; border-color: #FCA5A5; background: #FEF2F2; }
  .desc { font-size: 12.5px; color: #3C362E; line-height: 1.4; }
  .cond { font-size: 11.5px; color: var(--accent); font-weight: 700; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { padding: 8px 10px; border-bottom: 1px solid #ECE4D7; text-align: right; }
  th:first-child, td:first-child { text-align: left; }
  th { background: var(--bg); font-size: 11.5px; font-weight: 900; cursor: pointer; position: sticky; top: 0; }
  tr:hover td { background: #F7F1E5; cursor: pointer; }
  .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }
  input[type="search"] { flex: 1; min-width: 220px; padding: 9px 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--bg); font-size: 13px; color: var(--ink); }
  .weapons-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 10px; }
  .evo-row { font-size: 12px; padding: 5px 7px; border-radius: 7px; background: #FFF; border: 1px solid #EAE2D5; }
  .evo-row.hit { border-color: var(--accent); background: #F0FDFA; }
  .belt-btn { font-size: 11px; font-weight: 800; padding: 4px 8px; border-radius: 7px; border: 1.5px solid var(--ink); background: #FFF; cursor: pointer; }
  .belt-btn.in { background: #15803D; border-color: #15803D; color: #FFF; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <div class="row">
        <h1>NShapes 30-Node Synergy Graph Explorer</h1>
        <span id="b-ver" class="pill"></span>
        <span id="b-pass" class="pill ok"></span>
        <span id="b-honesty" class="pill ok"></span>
        <span id="b-coop" class="pill ok"></span>
      </div>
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
        <div class="row">
          <strong>30 Granular Nodes</strong>
          <span class="sub" style="margin:0">(20 Core inner/upper ring · 10 Card Traits violet-ringed)</span>
        </div>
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
    <div style="overflow-x:auto">
      <table id="score-table">
        <thead>
          <tr>
            <th>Node</th><th>Kind</th><th>Bridges (≥8)</th><th>Weapons (≥6)</th>
            <th>▲ Enables (≥4)</th><th>◆ Payoffs (≥4)</th><th>⇄ Anti (≥2)</th><th>Connected</th><th>Status</th>
          </tr>
        </thead>
        <tbody></tbody>
      </table>
    </div>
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
  const DATA = JSON.parse(document.getElementById('synergy-data').textContent);
  const NODE_MAP = Object.fromEntries(DATA.nodes.map(n => [n.id, n]));
  const WEAPON_MAP = Object.fromEntries(DATA.weapons.map(w => [w.id, w]));
  const GROUP_MAP = Object.fromEntries(DATA.filterGroups.map(g => [g.id, g]));

  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  // Header
  document.getElementById('b-ver').textContent = 'v' + DATA.version;
  document.getElementById('b-pass').textContent = DATA.summary.passingNodes + '/' + DATA.summary.totalNodes + ' Nodes PASS';
  const hEl = document.getElementById('b-honesty');
  hEl.textContent = DATA.summary.honestyIssues.length === 0 ? 'Honesty: 100% Verified' : DATA.summary.honestyIssues.length + ' Honesty Issues';
  hEl.className = 'pill ' + (DATA.summary.honestyIssues.length === 0 ? 'ok' : 'err');
  const cEl = document.getElementById('b-coop');
  cEl.textContent = 'Solo / Co-Op: ' + DATA.coopCount + '/' + DATA.summary.totalNodes;
  cEl.className = 'pill ' + (DATA.coopInSync ? 'ok' : 'err');
  document.getElementById('hdr-sub').textContent =
    DATA.summary.totalWeapons + ' Armory Weapons · ' + DATA.summary.totalEvolutions + ' Evolutions · ' +
    DATA.summary.totalEdges + ' Graph Bridges · ' + DATA.summary.workhorseCount + '/' + DATA.limits.maxWorkhorses +
    ' Workhorses · Auto-generated from live TS data (' + DATA.generatedAt.slice(0, 10) + ')';

  // State
  let activeTab = 'graph';
  let selNode = 'destruction';
  let pairNode = null;
  let roleFilter = 'all';
  let filters = [];
  let matchMode = 'all';
  let searchQ = '';
  let belt = ['blast-powder', 'flint-spark', 'cascade-core', 'field-stone', 'mending-charm'];

  // Tabs
  document.querySelectorAll('.tabs .tab').forEach(btn => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll('.tabs .tab').forEach(b => b.classList.toggle('active', b === btn));
      ['graph', 'scorecard', 'armory'].forEach(t => {
        document.getElementById('tab-' + t).classList.toggle('hidden', t !== activeTab);
      });
    });
  });

  // Role buttons
  document.querySelectorAll('#role-btns .chip').forEach(btn => {
    btn.addEventListener('click', () => {
      roleFilter = btn.dataset.role;
      document.querySelectorAll('#role-btns .chip').forEach(b => {
        const on = b === btn;
        b.classList.toggle('on', on);
        b.style.background = on ? '#1E1C1A' : '';
        b.style.borderColor = on ? '#1E1C1A' : '';
      });
      renderGraph();
      renderInspector();
    });
  });

  const posMap = {};
  DATA.nodes.forEach((n, i) => {
    const a = (i / DATA.nodes.length) * Math.PI * 2 - Math.PI / 2;
    const cx = 320, cy = 320, r = 236;
    posMap[n.id] = {
      x: cx + Math.cos(a) * r,
      y: cy + Math.sin(a) * r,
      lx: cx + Math.cos(a) * (r + 34),
      ly: cy + Math.sin(a) * (r + 34),
    };
  });

  function itemsForNode(nodeId) {
    const out = [];
    DATA.weapons.forEach(w => {
      if (w.enables.includes(nodeId) || w.payoffs.includes(nodeId) || w.anti.includes(nodeId)) {
        out.push({ kind: 'weapon', id: w.id, weaponId: w.id, name: w.name, tagline: w.description, enables: w.enables, payoffs: w.payoffs, anti: w.anti });
      }
      w.evolutions.forEach(e => {
        if (e.enables.includes(nodeId) || e.payoffs.includes(nodeId) || e.anti.includes(nodeId)) {
          out.push({ kind: 'evolution', id: e.id, weaponId: w.id, slotIndex: e.slotIndex, name: e.name, tagline: e.tagline, conditionText: e.conditionText, enables: e.enables, payoffs: e.payoffs, anti: e.anti });
        }
      });
    });
    return out;
  }

  function itemRoles(item, nodeId) {
    const r = [];
    if (item.enables.includes(nodeId)) r.push('enabler');
    if (item.payoffs.includes(nodeId)) r.push('payoff');
    if (item.anti.includes(nodeId)) r.push('anti');
    return r;
  }

  function renderGraph() {
    const svg = document.getElementById('graph-svg');
    const selMeta = NODE_MAP[selNode];
    const neighbors = new Set(selMeta.score.connectedNodes);
    const parts = [];

    DATA.edges.forEach(e => {
      const touchesSel = e.a === selNode || e.b === selNode;
      if (!touchesSel && e.weight < 3) return;
      const isPair = pairNode && ((e.a === selNode && e.b === pairNode) || (e.b === selNode && e.a === pairNode));
      const p1 = posMap[e.a], p2 = posMap[e.b];
      const stroke = isPair ? '#DC2626' : touchesSel ? selMeta.color : '#C9BFA9';
      const op = isPair ? 0.95 : touchesSel ? 0.62 : 0.14;
      const w = isPair ? 4 : touchesSel ? Math.min(3.4, 1 + e.weight * 0.35) : 0.9;
      parts.push('<line class="edge" data-a="' + e.a + '" data-b="' + e.b + '" x1="' + p1.x + '" y1="' + p1.y + '" x2="' + p2.x + '" y2="' + p2.y + '" stroke="' + stroke + '" stroke-opacity="' + op + '" stroke-width="' + w + '" />');
    });

    DATA.nodes.forEach(n => {
      const p = posMap[n.id];
      const isSel = n.id === selNode;
      const isPair = n.id === pairNode;
      const isNb = neighbors.has(n.id);
      const r = isSel ? 13 : isPair ? 11 : isNb ? 8.5 : 6;
      const fill = (isSel || isPair || isNb) ? n.color : '#E7E0D3';
      const stroke = isSel ? '#1E1C1A' : isPair ? '#DC2626' : n.kind === 'trait' ? '#6D28D9' : '#FFFFFF';
      const sw = isSel ? 3 : isPair ? 2.5 : 1.5;
      const lblColor = (isSel || isPair) ? '#1E1C1A' : isNb ? '#3F3A32' : '#9B9283';
      const fw = (isSel || isPair) ? '800' : '600';
      parts.push(
        '<g class="node-g" data-id="' + n.id + '">' +
        '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + r + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '" />' +
        '<text x="' + p.lx + '" y="' + (p.ly + 4) + '" text-anchor="middle" font-size="10.5" font-weight="' + fw + '" fill="' + lblColor + '">' + esc(n.label) + '</text>' +
        '</g>'
      );
    });

    svg.innerHTML = parts.join('');
    svg.querySelectorAll('.node-g').forEach(g => {
      g.addEventListener('click', () => {
        const id = g.dataset.id;
        if (id === selNode) pairNode = null;
        else if (neighbors.has(id) && pairNode !== id) pairNode = id;
        else { selNode = id; pairNode = null; }
        renderGraph();
        renderNodeChips();
        renderInspector();
      });
    });
    svg.querySelectorAll('.edge').forEach(el => {
      el.addEventListener('click', () => {
        selNode = el.dataset.a;
        pairNode = el.dataset.b;
        renderGraph();
        renderNodeChips();
        renderInspector();
      });
    });
  }

  function renderNodeChips() {
    const box = document.getElementById('node-chips');
    box.innerHTML = DATA.nodes.map(n => {
      const on = n.id === selNode;
      return '<button class="chip ' + (on ? 'on' : '') + '" data-id="' + n.id + '" style="border-color:' + n.color + ';background:' + (on ? n.color : n.paleBg) + '">' + esc(n.label) + '</button>';
    }).join('');
    box.querySelectorAll('.chip').forEach(b => {
      b.addEventListener('click', () => {
        selNode = b.dataset.id;
        pairNode = null;
        renderGraph();
        renderNodeChips();
        renderInspector();
      });
    });
  }

  function renderInspector() {
    const n = NODE_MAP[selNode];
    const s = n.score;
    const edgeList = DATA.edges
      .filter(e => e.a === selNode || e.b === selNode)
      .map(e => ({ other: e.a === selNode ? e.b : e.a, weight: e.weight, items: e.items }))
      .sort((x, y) => y.weight - x.weight || x.other.localeCompare(y.other));

    let items = pairNode
      ? (edgeList.find(e => e.other === pairNode)?.items ?? [])
      : itemsForNode(selNode);
    if (roleFilter !== 'all') items = items.filter(it => itemRoles(it, selNode).includes(roleFilter));

    const el = document.getElementById('inspector');
    el.innerHTML =
      '<div class="row" style="justify-content:space-between">' +
        '<div><h2><span class="dot" style="background:' + n.color + ';width:12px;height:12px"></span>' + esc(n.label) + ' <span class="sub">(' + n.id + ')</span></h2></div>' +
        '<span class="pill ' + (s.pass ? 'ok' : 'err') + '">' + (s.pass ? 'PASS' : 'FAIL') + '</span>' +
      '</div>' +
      '<p class="desc">' + esc(n.description) + '</p>' +
      '<p class="desc" style="color:#991B1B;font-weight:600;margin-top:4px">Tradeoff: ' + esc(n.antiDescription) + '</p>' +
      '<div class="row" style="margin:10px 0">' +
        '<span class="pill">Bridges: ' + s.bridges + '</span>' +
        '<span class="pill">Weapons: ' + s.distinctWeapons + '</span>' +
        '<span class="pill">▲ Enables: ' + s.enablers + '</span>' +
        '<span class="pill">◆ Payoffs: ' + s.payoffs + '</span>' +
        '<span class="pill">⇄ Anti: ' + s.anti + '</span>' +
      '</div>' +
      '<div class="sub" style="font-weight:800;margin-bottom:6px">Connected Nodes (' + edgeList.length + ') — click to isolate edge:</div>' +
      '<div class="chips" id="nb-chips" style="margin-bottom:10px">' +
        '<button class="chip ' + (!pairNode ? 'on' : '') + '" data-nb="" style="' + (!pairNode ? 'background:#1E1C1A;border-color:#1E1C1A' : '') + '">All (' + itemsForNode(selNode).length + ')</button>' +
        edgeList.map(e => {
          const m = NODE_MAP[e.other];
          const on = pairNode === e.other;
          return '<button class="chip ' + (on ? 'on' : '') + '" data-nb="' + e.other + '" style="border-color:' + m.color + ';background:' + (on ? m.color : m.paleBg) + '">' + esc(m.label) + ' (' + e.weight + ')</button>';
        }).join('') +
      '</div>' +
      '<div class="sub" style="font-weight:800;margin-bottom:6px">' +
        (pairNode ? 'Bridging ' + esc(n.label) + ' ↔ ' + esc(NODE_MAP[pairNode].label) : 'Touching ' + esc(n.label)) +
        ' (' + items.length + ')</div>' +
      '<div class="items">' +
        items.map(it => {
          const roles = itemRoles(it, selNode);
          const parent = WEAPON_MAP[it.weaponId];
          return '<div class="item">' +
            '<div class="item-head">' +
              '<span class="kind-badge">' + (it.kind === 'weapon' ? 'BASE' : 'EVO ' + ((it.slotIndex ?? 0) + 1)) + '</span>' +
              '<strong>' + esc(it.name) + (it.kind === 'evolution' && parent ? ' · ' + esc(parent.name) : '') + '</strong>' +
              roles.map(r => '<span class="role-tag ' + (r === 'anti' ? 'anti' : '') + '">' + (r === 'enabler' ? '▲ Enables' : r === 'payoff' ? '◆ Payoff' : '⇄ Anti') + '</span>').join('') +
            '</div>' +
            (it.conditionText ? '<div class="cond">Charge: ' + esc(it.conditionText) + '</div>' : '') +
            '<div class="desc">' + esc(it.tagline) + '</div>' +
          '</div>';
        }).join('') +
      '</div>';

    el.querySelectorAll('#nb-chips .chip').forEach(b => {
      b.addEventListener('click', () => {
        pairNode = b.dataset.nb || null;
        renderGraph();
        renderInspector();
      });
    });
  }

  function renderScorecard() {
    const hb = document.getElementById('honesty-box');
    if (DATA.summary.honestyIssues.length === 0) {
      hb.innerHTML = '<div class="pill ok" style="display:inline-block;margin-bottom:10px">✓ 0 mechanical-honesty violations across all ' + DATA.summary.totalWeapons + ' weapons &amp; ' + DATA.summary.totalEvolutions + ' evolutions</div>';
    } else {
      hb.innerHTML = '<div class="pill err" style="display:block;margin-bottom:10px">' + DATA.summary.honestyIssues.map(i => esc(i.kind + ':' + i.id + ' → ' + i.tag)).join('<br/>') + '</div>';
    }
    const tbody = document.querySelector('#score-table tbody');
    tbody.innerHTML = DATA.nodes.map(n => {
      const s = n.score;
      return '<tr data-id="' + n.id + '">' +
        '<td><span class="dot" style="background:' + n.color + '"></span><strong>' + esc(n.label) + '</strong> <span class="sub">(' + n.id + ')</span></td>' +
        '<td>' + n.kind + '</td>' +
        '<td>' + s.bridges + '</td><td>' + s.distinctWeapons + '</td>' +
        '<td>' + s.enablers + '</td><td>' + s.payoffs + '</td><td>' + s.anti + '</td>' +
        '<td>' + s.connectedNodes.length + '</td>' +
        '<td style="font-weight:900;color:' + (s.pass ? '#15803D' : '#DC2626') + '">' + (s.pass ? 'PASS' : 'FAIL') + '</td>' +
      '</tr>';
    }).join('');
    tbody.querySelectorAll('tr').forEach(tr => {
      tr.addEventListener('click', () => {
        selNode = tr.dataset.id;
        pairNode = null;
        document.querySelector('.tabs .tab[data-tab="graph"]').click();
        renderGraph();
        renderNodeChips();
        renderInspector();
      });
    });
  }

  function expandSelectedFilters() {
    const out = new Set();
    filters.forEach(f => {
      if (GROUP_MAP[f]) GROUP_MAP[f].attrs.forEach(a => out.add(a));
      else if (NODE_MAP[f]) out.add(f);
    });
    return [...out];
  }

  function weaponAttrs(w) {
    return [...new Set([...w.enables, ...w.payoffs, ...w.anti])];
  }

  function renderArmory() {
    // Belt
    document.getElementById('belt-count').textContent = belt.length;
    const beltBox = document.getElementById('belt-slots');
    beltBox.innerHTML = belt.map(id => {
      const w = WEAPON_MAP[id];
      return '<button class="chip on" data-rm="' + id + '" style="background:#1E1C1A;border-color:#1E1C1A">' + esc(w ? w.name : id) + ' ×</button>';
    }).join('');
    beltBox.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      belt = belt.filter(x => x !== b.dataset.rm);
      renderArmory();
    }));

    const counts = {};
    belt.forEach(id => {
      const w = WEAPON_MAP[id];
      if (!w) return;
      weaponAttrs(w).forEach(a => { counts[a] = (counts[a] || 0) + 1; });
    });
    const overlaps = Object.entries(counts).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]);
    document.getElementById('belt-overlaps').innerHTML = overlaps.length
      ? overlaps.map(([a, c]) => {
          const m = NODE_MAP[a];
          return '<span class="pill" style="background:' + m.paleBg + ';border-color:' + m.color + '">' + esc(m.label) + ' ×' + c + '</span>';
        }).join('')
      : '<span class="sub">Pick 2+ synergistic weapons to see shared nodes.</span>';

    // Filter chips
    const fg = document.getElementById('filter-groups');
    fg.innerHTML = DATA.filterGroups.map(g => {
      const on = filters.includes(g.id);
      return '<button class="chip ' + (on ? 'on' : '') + '" data-fg="' + g.id + '" style="border-color:' + g.color + ';background:' + (on ? g.color : g.paleBg) + '">' + esc(g.label) + '</button>';
    }).join('');
    fg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.fg;
      filters = filters.includes(k) ? filters.filter(x => x !== k) : [...filters, k];
      renderArmory();
    }));

    const sub = document.getElementById('filter-subchips');
    const expanded = DATA.filterGroups.filter(g => g.expandable && (filters.includes(g.id) || g.attrs.some(a => filters.includes(a))));
    sub.innerHTML = expanded.flatMap(g => g.attrs.map(a => {
      const m = NODE_MAP[a];
      const on = filters.includes(a);
      return '<button class="chip ' + (on ? 'on' : '') + '" data-sub="' + a + '" style="border-color:' + m.color + ';background:' + (on ? m.color : m.paleBg) + '">' + esc(m.label) + '</button>';
    })).join('');
    sub.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.sub;
      filters = filters.includes(k) ? filters.filter(x => x !== k) : [...filters, k];
      renderArmory();
    }));

    const wanted = expandSelectedFilters();
    const q = searchQ.trim().toLowerCase();
    const matched = DATA.weapons.filter(w => {
      const allTags = new Set(weaponAttrs(w));
      w.evolutions.forEach(e => [...e.enables, ...e.payoffs, ...e.anti].forEach(a => allTags.add(a)));
      if (wanted.length > 0) {
        const ok = matchMode === 'all' ? wanted.every(t => allTags.has(t)) : wanted.some(t => allTags.has(t));
        if (!ok) return false;
      }
      if (!q) return true;
      const hay = (w.id + ' ' + w.name + ' ' + w.description + ' ' + w.evolutions.map(e => e.name + ' ' + e.tagline).join(' ')).toLowerCase();
      return hay.includes(q);
    });

    document.getElementById('armory-count').textContent = 'Showing ' + matched.length + ' / ' + DATA.weapons.length + ' Armory Weapons';
    const grid = document.getElementById('weapons-grid');
    grid.innerHTML = matched.map(w => {
      const inBelt = belt.includes(w.id);
      return '<div class="item">' +
        '<div class="item-head" style="justify-content:space-between">' +
          '<div><strong>' + esc(w.name) + '</strong> <span class="sub">(' + esc(w.role) + ')</span></div>' +
          '<button class="belt-btn ' + (inBelt ? 'in' : '') + '" data-toggle="' + w.id + '">' + (inBelt ? 'In Belt ✓' : '+ Belt') + '</button>' +
        '</div>' +
        '<div class="desc">' + esc(w.description) + '</div>' +
        '<div class="chips">' +
          w.enables.map(a => '<span class="role-tag">▲ ' + esc(NODE_MAP[a].label) + '</span>').join('') +
          w.payoffs.map(a => '<span class="role-tag">◆ ' + esc(NODE_MAP[a].label) + '</span>').join('') +
          w.anti.map(a => '<span class="role-tag anti">⇄ ' + esc(NODE_MAP[a].label) + '</span>').join('') +
        '</div>' +
        w.evolutions.map(e => {
          const eTags = new Set([...e.enables, ...e.payoffs, ...e.anti]);
          const hit = wanted.length > 0 && wanted.some(t => eTags.has(t));
          return '<div class="evo-row ' + (hit ? 'hit' : '') + '"><strong>' + esc(e.name) + '</strong>: ' + esc(e.tagline) + '</div>';
        }).join('') +
      '</div>';
    }).join('');

    grid.querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.toggle;
      if (belt.includes(id)) belt = belt.filter(x => x !== id);
      else if (belt.length < 6) belt = [...belt, id];
      renderArmory();
    }));
  }

  document.getElementById('armory-search').addEventListener('input', e => {
    searchQ = e.target.value;
    renderArmory();
  });
  document.getElementById('match-mode-btn').addEventListener('click', e => {
    matchMode = matchMode === 'all' ? 'any' : 'all';
    e.target.textContent = 'Match: ' + matchMode.toUpperCase();
    renderArmory();
  });
  document.getElementById('clear-filters-btn').addEventListener('click', () => {
    filters = [];
    searchQ = '';
    document.getElementById('armory-search').value = '';
    renderArmory();
  });

  renderGraph();
  renderNodeChips();
  renderInspector();
  renderScorecard();
  renderArmory();
})();
</script>
</body>
</html>
`;

fs.writeFileSync(OUT_FILE, html, 'utf8');
console.log(
  `✓ Generated ${path.relative(REPO_ROOT, OUT_FILE)} (${audit.totalNodes} nodes, ${audit.totalWeapons} weapons, ${audit.totalEvolutions} evos, ${audit.edges.length} edges, ${audit.honestyIssues.length} honesty issue(s))`
);
