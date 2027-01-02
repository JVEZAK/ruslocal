// RunsLocal static site builder — v9.9
// Usage: node build.js            → writes dist/ (deploy to Vercel) and artifact/ (preview)
// Change SITE when the domain is final; everything (canonicals, sitemap, llms.txt) follows it.
const fs = require("fs");
const path = require("path");
const RL = require("./src/engine.js");
const { CATEGORIES, TOOLS } = require("./src/tools.js");

const SITE = process.env.SITE || "https://runslocalai.com";
const BRAND = "RunsLocal";
const CSS = fs.readFileSync("src/style.css", "utf8");
const ENGINE = fs.readFileSync("src/engine.js", "utf8");
const DEF = { ram: 32, ramBw: 70, ctx: 8192 }; // assumptions for static pages
const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,800&family=IBM+Plex+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;600&display=swap">`;
const prosTps = t => t >= 150 ? "over 150" : "about " + RL.fmtTps(t);
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const gpus = RL.flat.filter(h => h[3] !== "c");
const gpuFile = h => `gpu/${RL.slug(h[0])}.html`;
const modelFile = m => `model/${RL.slug(m[0])}.html`;
const clean = f => f.replace(/\.html$/, "");
const memLabel = h => h[3] === "u" ? `${h[1]} GB unified memory` : `${h[1]} GB of VRAM`;

// v8.9: search snippets show ~160-200 characters, so keep whole sentences up to 200 and,
// if the first sentence alone is longer, cut at a word boundary with an ellipsis (never mid-word).
function metaDesc(text, max = 200) {
  const t = String(text).replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const sents = t.split(/(?<=[.!?])\s+(?=[A-Z(])/); // sentence ends only before a capital, so "4.5B" stays whole
  let out = "";
  for (const x of sents) { const next = out ? out + " " + x : x; if (next.length > max) break; out = next; }
  if (out.length >= 70) return out;
  const cut = t.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:(-]+$/, "") + "…";
}
function head({ title, desc, url, ld }) {
  desc = metaDesc(desc);
  return `<title>${esc(title)}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:type" content="website"><meta name="twitter:card" content="summary">
${FONTS}
${ld ? `<script type="application/ld+json">${JSON.stringify(ld)}</script>` : ""}
<style>${CSS}</style>`;
}
const fullDoc = (h, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${h}
</head><body>${body}</body></html>
`;
const topbar = (rootRel) => `<header class="top"><a class="brand" href="${rootRel}index.html" style="text-decoration:none;color:inherit">Runs<b>Local</b></a><span class="topnav"><a href="${rootRel}index.html">GPU checker</a><a href="${rootRel}tools/index.html">Local AI tools</a><a href="${rootRel}about.html">How it works</a><span class="ver">${RL.VERSION} · data ${RL.DATA_DATE}</span></span></header>`;
const footer = `<footer><span>${BRAND} ${RL.VERSION} · Model list updated ${RL.DATA_DATE}</span><span>Estimates only. Not affiliated with any GPU or model maker.</span></footer>`;
// v7.2: specialist models (tag "medical") stay on their own pages but are left out of general "best model" picks.
const general = x => !/medical/.test(x.m[4]);
const faq = qa => ({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: qa.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });

// ---------- GPU pages ----------
function gpuPage(h) {
  const rows = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx);
  const runs = rows.filter(x => ["gpu", "squeeze"].includes(x.r.tier));
  const full = rows.filter(x => x.r.tier === "gpu");
  const off = rows.filter(x => x.r.tier === "off");
  const best = full.filter(general).sort((a, b) => b.m[1] - a.m[1]).slice(0, 3);
  const fast = full.slice(0, 2);
  const ramNote = h[3] === "d" ? `, assuming ${DEF.ram} GB of DDR5 system RAM` : "";
  let answer = `With ${memLabel(h)}, the ${h[0]} runs ${full.length} of ${RL.MODELS.length} popular open models fully in fast memory at Q4_K_M or better (8K context${ramNote}).`;
  if (best.length) answer += ` The largest that fit are ${best.map(x => `${x.m[0]} (${x.r.q})`).join(", ")}.`;
  if (fast.length) answer += ` Fastest: ${fast.map(x => `${x.m[0]} at ${prosTps(x.r.tps)} tokens/sec`).join(" and ")}.`;
  if (off.length) answer += ` ${off.length} more ${off.length === 1 ? "runs" : "run"} with offload to system RAM, but slower.`;
  // v4.1: second quotable Q&A per GPU page — best coding model that fits (visible + JSON-LD)
  const codeQ = `What is the best coding model for the ${h[0]}?`;
  const codeFit = full.filter(x => /coding/.test(x.m[4])).sort((a, b) => b.m[1] - a.m[1]);
  const codeOff = rows.filter(x => /coding/.test(x.m[4]) && ["squeeze", "off"].includes(x.r.tier)).sort((a, b) => b.r.tps - a.r.tps);
  let codeA;
  if (codeFit.length) {
    codeA = `The largest coding-focused model that fits fully in the ${h[0]}'s ${memLabel(h)} is ${codeFit[0].m[0]} (${codeFit[0].r.q}, ${prosTps(codeFit[0].r.tps)} tokens/sec at 8K context).`;
    if (codeFit.length > 1) codeA += ` Other coding models that fit: ${listJoin(codeFit.slice(1, 4).map(x => `${x.m[0]} (${prosTps(x.r.tps)} tokens/sec)`))}.`;
  } else if (codeOff.length) {
    codeA = `No coding-focused model in our list fits fully in ${memLabel(h)} at Q4_K_M or better. The best option is ${codeOff[0].m[0]}, which runs ${codeOff[0].r.tier === "off" ? "with offload to system RAM" : "at " + codeOff[0].r.q} at ${prosTps(codeOff[0].r.tps)} tokens/sec.`;
  } else codeA = `No coding-focused model in our list runs well with ${memLabel(h)}; try a small general model or a cloud API.`;
  const title = `What AI models can the ${h[0]} run? | ${BRAND}`;
  const url = `${SITE}/${clean(gpuFile(h))}`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="../index.html">All hardware</a> / ${esc(h[0])}</p>
<h1>What AI models can the ${esc(h[0])} run?</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check with your own RAM and context length</a>
<div class="tablewrap"><table class="ref"><thead><tr><th>Model</th><th>Result</th><th>Best quant</th><th>Memory needed</th><th>Est. speed</th></tr></thead><tbody>
${rows.map(({ m, r }) => `<tr><td><a href="../${modelFile(m)}">${esc(m[0])}</a><br><span class="meta">${esc(m[4])}</span></td><td><span class="tag ${RL.TIER[r.tier][1]}">${RL.TIER[r.tier][0]}</span></td><td class="num">${r.q}</td><td class="num">${r.need.toFixed(1)} GB</td><td class="num">${r.tps ? RL.fmtTps(r.tps) + " tok/s" : "—"}</td></tr>`).join("\n")}
</tbody></table></div>
<p class="meta">Specs used: ${memLabel(h)}, ${h[2]} GB/s memory bandwidth. Speeds are estimates for generating text with llama.cpp-style runtimes; real numbers usually land within about 20%.</p>
<h2 class="sec">${esc(codeQ)}</h2><p>${esc(codeA)}</p>
<h2 class="sec">Similar hardware</h2><p class="links">${gpus.filter(x => x !== h).sort((a, b) => Math.abs(Math.log(a[1] / h[1])) - Math.abs(Math.log(b[1] / h[1])) || Math.abs(a[2] - h[2]) - Math.abs(b[2] - h[2])).slice(0, 5).map(x => `<a href="../${gpuFile(x)}">${esc(x[0])}</a>`).join("")}${h[3] === "d" ? TIERS.filter(([gb]) => gb === h[1]).map(([gb]) => `<a href="../${bestFile(gb)}">Best models for ${gb} GB GPUs</a>`).join("") : UTIERS.filter(([gb]) => gb === h[1]).map(([gb]) => `<a href="../${uBestFile(gb)}">Best models for ${gb} GB unified memory</a>`).join("")}</p>
<h2 class="sec">Apps that support the ${esc(h[0])}</h2>
<p class="links">${TOOLS.filter(t => !t.via && t.gpu.includes(vendorOf(h))).map(t => `<a href="../${toolFile(t)}">${esc(t.name)}</a>`).join("")}</p>
${footer}</div>`;
  const desc = answer.slice(0, 300);
  return fullDoc(head({ title, desc, url, ld: faq([[`What AI models can the ${h[0]} run?`, answer], [codeQ, codeA]]) }), body);
}

// ---------- Model pages ----------
function modelPage(m) {
  const kv = m[3];
  const quantRows = RL.QUANTS.map(([q, b]) => [q, m[1] * b / 8 + kv + RL.OVERHEAD]);
  const res = gpus.map(h => ({ h, r: RL.evaluate(m, h, DEF.ram, DEF.ramBw, DEF.ctx) }));
  const full = res.filter(x => x.r.tier === "gpu").sort((a, b) => a.h[1] - b.h[1] || b.r.tps - a.r.tps);
  const off = res.filter(x => x.r.tier === "off").sort((a, b) => b.r.tps - a.r.tps);
  const q4 = quantRows[3][1];
  const moe = m[1] !== m[2];
  const cheapest = full.filter(x => x.h[3] === "d").sort((a, b) => a.h[1] - b.h[1] || a.h[2] - b.h[2])[0];
  let answer = `${m[0]} has ${m[1]}B parameters${moe ? ` (${m[2]}B active per token, mixture-of-experts)` : ""}. At Q4_K_M with 8K context it needs about ${q4.toFixed(1)} GB of memory.`;
  if (cheapest) answer += ` The smallest graphics card that runs it fully on the GPU is about ${cheapest.h[1]} GB, such as the ${cheapest.h[0]}.`;
  else if (full.length) answer += ` It needs a large unified-memory machine such as the ${full[0].h[0]}, or a multi-GPU setup.`;
  else answer += ` It is too large for any single consumer card or Mac in our list at Q4; it needs a multi-GPU server.`;
  if (moe && off.length) answer += ` Because only ${m[2]}B parameters are active, it still runs usably with offload to system RAM on cards like the ${off[0].h[0]}.`;
  // v2.3: internal links to the 4 models closest in total size
  // v8.6: link a model to its newer / previous version in the same family (internal links + freshness for searchers)
  const NEWER = { "Muse Glimmer 30B": "Muse Glimmer 1.5 30B", "Kolibri-1 78B-A3.5B": "Kolibri-1.1 75B-A3.4B", "Recursive Flint 40B-A2.5B": "Recursive Flint 1.1 40B-A2.5B" };
  const byName = n => RL.MODELS.find(x => x[0] === n);
  const newer = byName(NEWER[m[0]]), older = byName(Object.keys(NEWER).find(k => NEWER[k] === m[0]));
  const versionLine = newer ? `<p class="meta">A newer version is out: <a href="../${modelFile(newer)}">${esc(newer[0])}</a>.</p>`
    : older ? `<p class="meta">Previous version: <a href="../${modelFile(older)}">${esc(older[0])}</a>.</p>` : "";
  const similar = RL.MODELS.filter(x => x !== m).sort((a, b) => Math.abs(Math.log(a[1] / m[1])) - Math.abs(Math.log(b[1] / m[1]))).slice(0, 4);
  // v4.0: second quotable Q&A per model page — "Can I run X on a Mac?" (visible + JSON-LD)
  const macs = res.filter(x => x.h[3] === "u" && x.r.tier === "gpu" && /^M\d/.test(x.h[0])).sort((a, b) => a.h[1] - b.h[1] || b.r.tps - a.r.tps);
  const macQ = `Can I run ${m[0]} on a Mac?`;
  const macA = macs.length
    ? `Yes, on an Apple Silicon Mac with at least ${macs[0].h[1]} GB of unified memory, such as the ${macs[0].h[0]} (${macs[0].r.q}, ${prosTps(macs[0].r.tps)} tokens/sec). macOS lets the GPU use roughly 70-75% of unified memory, so smaller Macs can't hold it at Q4_K_M or better.`
    : `Not at Q4_K_M or better: at about ${q4.toFixed(1)} GB it is larger than the usable GPU memory of any Mac in our list (up to about ${Math.round(512 * 0.72)} GB on a 512 GB M3 Ultra).`;
  // v4.2: third quotable Q&A per model page — "How much VRAM does X need?" (visible + JSON-LD)
  const vramQ = `How much VRAM does ${m[0]} need?`;
  const vramA = `With 8K context, ${m[0]} needs about ${quantRows[0][1].toFixed(1)} GB at Q8_0, ${q4.toFixed(1)} GB at Q4_K_M and ${quantRows[5][1].toFixed(1)} GB at IQ2_M (weights plus KV cache and about ${RL.OVERHEAD} GB overhead). Each extra 8K tokens of context adds about ${kv} GB.`;
  const title = `What GPU do I need to run ${m[0]}? | ${BRAND}`;
  const url = `${SITE}/${clean(modelFile(m))}`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="index.html">All models</a> / ${esc(m[0])}</p>
<h1>What GPU do I need to run ${esc(m[0])}?</h1>
<p class="answer">${esc(answer)}</p>
${versionLine}<a class="cta" href="../index.html">Check your own hardware</a>
<h2 class="sec">Memory by quantization (8K context)</h2>
<div class="tablewrap"><table class="ref"><thead><tr><th>Quant</th><th>Bits per weight</th><th>Memory needed</th></tr></thead><tbody>
${quantRows.map(([q, n], i) => `<tr><td class="num">${q}</td><td class="num">${RL.QUANTS[i][1]}</td><td class="num">${n.toFixed(1)} GB</td></tr>`).join("\n")}
</tbody></table></div>
<h2 class="sec">Hardware that runs it fully in fast memory</h2>
${full.length ? `<div class="tablewrap"><table class="ref"><thead><tr><th>Hardware</th><th>Memory</th><th>Best quant</th><th>Est. speed</th></tr></thead><tbody>
${full.map(({ h, r }) => `<tr><td><a href="../${gpuFile(h)}">${esc(h[0])}</a></td><td class="num">${h[1]} GB</td><td class="num">${r.q}</td><td class="num">${RL.fmtTps(r.tps)} tok/s</td></tr>`).join("\n")}
</tbody></table></div>` : `<p class="meta">None of the single cards or machines in our list hold it at Q4_K_M or better.</p>`}
${off.length ? `<h2 class="sec">Runs with offload to system RAM (slower)</h2>
<p class="links">${off.slice(0, 24).map(({ h, r }) => `<a href="../${gpuFile(h)}">${esc(h[0])}</a> <span class="meta">~${RL.fmtTps(r.tps)} tok/s</span>`).join(" · ")}</p>` : ""}
<h2 class="sec">${esc(vramQ)}</h2><p>${esc(vramA)}</p>
<h2 class="sec">${esc(macQ)}</h2><p>${esc(macA)}</p>
<h2 class="sec">Similar-size models</h2><p class="links">${similar.map(x => `<a href="../${modelFile(x)}">${esc(x[0])}</a>`).join("")}</p>
<h2 class="sec">Best models by VRAM</h2><p class="links">${TIERS.map(([gb]) => `<a href="../${bestFile(gb)}">${gb} GB GPU</a>`).join("")}${UTIERS.map(([gb]) => `<a href="../${uBestFile(gb)}">${gb} GB Mac / unified</a>`).join("")}</p>
<p class="meta">Assumes ${DEF.ram} GB of DDR5 system RAM for offload. Estimates only; real speeds usually land within about 20%.</p>
${footer}</div>`;
  return fullDoc(head({ title, desc: answer.slice(0, 300), url, ld: faq([[`What GPU do I need to run ${m[0]}?`, answer], [vramQ, vramA], [macQ, macA]]) }), body);
}


// ---------- Best model for N GB pages (v1.9) ----------
// One page per common VRAM size, using a typical card of that size for speed estimates.
const TIERS = [[6, "RTX 2060"], [8, "RTX 4060"], [10, "RTX 3080 10GB"], [11, "RTX 2080 Ti"], [12, "RTX 4070"], [16, "RTX 4070 Ti Super"], [20, "RX 7900 XT"], [24, "RTX 4090"], [32, "RTX 5090"], [48, "RTX 6000 Ada"], [72, "RTX PRO 5000 Blackwell 72GB"], [96, "RTX PRO 6000 Blackwell"]]; // v8.1: 48 GB (RTX 6000 Ada / RTX A6000); v5.5: 6 GB (RTX 2060); v5.4: 11 GB (RTX 2080 Ti); v3.8: workstation 72/96 GB tiers; v3.9: 10 GB (RTX 3080 10GB)
const bestFile = gb => `best/${gb}gb-gpu.html`;
const aGb = gb => ([8, 11, 18, 80, 84].includes(gb) ? "an " : "a ") + gb + " GB";
function bestPage([gb, ref]) {
  const h = RL.flat.find(x => x[0] === ref);
  const rows = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx);
  const full = rows.filter(x => x.r.tier === "gpu").sort((a, b) => b.m[1] - a.m[1]);
  const off = rows.filter(x => x.r.tier === "off" && x.m[2] < x.m[1] * 0.5 && x.r.tps >= 10).sort((a, b) => b.m[1] - a.m[1]);
  const top = full.filter(general).slice(0, 4);
  const cards = gpus.filter(x => x[3] === "d" && x[1] === gb);
  let answer = `The best local AI models for ${aGb(gb)} GPU are the largest that fit fully in VRAM at Q4_K_M or better: ${top.map(x => `${x.m[0]} (${x.r.q}, ${prosTps(x.r.tps)} tokens/sec on ${anA(ref)} ${ref})`).join(", ")}.`;
  if (off.length) answer += ` Mixture-of-experts models like ${off.slice(0, 2).map(x => `${x.m[0]} (~${RL.fmtTps(x.r.tps)} tok/s)`).join(" and ")} also run usably with offload to ${DEF.ram} GB of system RAM.`;
  answer += ` Estimates assume 8K context.`;
  const url = `${SITE}/${clean(bestFile(gb))}`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="../index.html">Home</a> / Best models for ${gb} GB GPUs</p>
<h1>Best local AI models for ${aGb(gb)} GPU</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check your exact card and RAM</a>
<h2 class="sec">Runs fully on ${aGb(gb)} card</h2>
<div class="tablewrap"><table class="ref"><thead><tr><th>Model</th><th>Best quant</th><th>Memory needed</th><th>Est. speed (${esc(ref)})</th></tr></thead><tbody>
${full.map(({ m, r }) => `<tr><td><a href="../${modelFile(m)}">${esc(m[0])}</a><br><span class="meta">${esc(m[4])}</span></td><td class="num">${r.q}</td><td class="num">${r.need.toFixed(1)} GB</td><td class="num">${RL.fmtTps(r.tps)} tok/s</td></tr>`).join("\n")}
</tbody></table></div>
${off.length ? `<h2 class="sec">Bigger models that run with offload</h2><p class="links">${off.map(({ m, r }) => `<a href="../${modelFile(m)}">${esc(m[0])}</a> <span class="meta">~${RL.fmtTps(r.tps)} tok/s</span>`).join(" · ")}</p>` : ""}
${cards.length ? `<h2 class="sec">${gb} GB graphics cards</h2><p class="links">${cards.map(c => `<a href="../${gpuFile(c)}">${esc(c[0])}</a>`).join("")}</p>` : ""}
<h2 class="sec">Other VRAM sizes</h2><p class="links">${TIERS.filter(t => t[0] !== gb).map(t => `<a href="${t[0]}gb-gpu.html">${t[0]} GB</a>`).join("")}<a href="no-gpu.html">No GPU</a><a href="coding.html">Best for coding</a><a href="vision.html">Best for images</a><a href="agentic.html">Best for agents</a></p>
<p class="meta">Speeds use the ${esc(ref)} (${h[2]} GB/s). Cards with the same VRAM but different bandwidth will be faster or slower in proportion.</p>
${footer}</div>`;
  return fullDoc(head({ title: `Best local AI models for ${aGb(gb)} GPU (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([[`What is the best local AI model for ${aGb(gb)} GPU?`, answer]]) }), body);
}

// ---------- Best model for N GB unified memory (v2.6) ----------
// Macs, DGX Spark and Ryzen AI Max share one memory pool; ~72% of it is usable for a model.
const UTIERS = [[8, "M3 8GB"], [16, "M5 16GB"], [24, "M4 Pro 24GB"], [32, "M5 32GB"], [36, "M5 Max 36GB"], [48, "M4 Pro 48GB"], [64, "M4 Max 64GB"], [96, "M3 Ultra 96GB"], [128, "M4 Max 128GB"], [192, "Ryzen AI Max+ PRO 495 192GB"], [256, "M3 Ultra 256GB"], [512, "M3 Ultra 512GB"]]; // v8.8: 192 GB unified (Ryzen AI Max+ PRO 495); v8.2: 8 GB unified (base M1/M2/M3 Macs); v4.8: 512 GB unified (M3 Ultra); v4.7: 256 GB unified (M3 Ultra) for big MoE models; v3.9: 96 GB unified (M3 Ultra)
// v8.8: "a Ryzen ..." vs "an M4 ...", "an RTX ..."
const anA = s => /^(?:[AEIOU]|M\d|RTX|RX)/i.test(s) ? "an" : "a";
const uBestFile = gb => `best/${gb}gb-unified-memory.html`;
function uBestPage([gb, ref]) {
  const h = RL.flat.find(x => x[0] === ref);
  const full = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx).filter(x => x.r.tier === "gpu").sort((a, b) => b.m[1] - a.m[1]);
  const top = full.filter(general).slice(0, 4);
  const fastBig = full.filter(x => x.m[2] < x.m[1] * 0.5 && x.m[4].includes("MoE")).sort((a, b) => b.m[1] - a.m[1]).slice(0, 2);
  const machines = gpus.filter(x => x[3] === "u" && x[1] === gb);
  const label = machines.some(x => /^M\d/.test(x[0])) ? `${aGb(gb)} Mac or unified-memory PC` : `${aGb(gb)} unified-memory PC`; // v8.8: no 192 GB Mac exists
  let answer = `The best local AI models for ${label} are the largest that fit in about ${Math.round(gb * 0.72)} GB of usable memory at Q4_K_M or better: ${top.map(x => `${x.m[0]} (${x.r.q}, ${prosTps(x.r.tps)} tokens/sec on ${anA(ref)} ${ref})`).join(", ")}.`;
  if (fastBig.length) answer += ` Mixture-of-experts models such as ${fastBig.map(x => x.m[0]).join(" and ")} stay fast because only their active parameters are read per token.`;
  answer += ` Estimates assume 8K context.`;
  const url = `${SITE}/${clean(uBestFile(gb))}`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="../index.html">Home</a> / Best models for ${gb} GB unified memory</p>
<h1>Best local AI models for ${label}</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check your exact machine</a>
<h2 class="sec">Fits in ${gb} GB of unified memory</h2>
<div class="tablewrap"><table class="ref"><thead><tr><th>Model</th><th>Best quant</th><th>Memory needed</th><th>Est. speed (${esc(ref)})</th></tr></thead><tbody>
${full.map(({ m, r }) => `<tr><td><a href="../${modelFile(m)}">${esc(m[0])}</a><br><span class="meta">${esc(m[4])}</span></td><td class="num">${r.q}</td><td class="num">${r.need.toFixed(1)} GB</td><td class="num">${RL.fmtTps(r.tps)} tok/s</td></tr>`).join("\n")}
</tbody></table></div>
${machines.length ? `<h2 class="sec">${gb} GB machines</h2><p class="links">${machines.map(c => `<a href="../${gpuFile(c)}">${esc(c[0])}</a>`).join("")}</p>` : ""}
<h2 class="sec">Other memory sizes</h2><p class="links">${UTIERS.filter(t => t[0] !== gb).map(t => `<a href="${t[0]}gb-unified-memory.html">${t[0]} GB unified</a>`).join("")}${TIERS.map(t => `<a href="${t[0]}gb-gpu.html">${t[0]} GB GPU</a>`).join("")}</p>
<p class="meta">Speeds use the ${esc(ref)} (${h[2]} GB/s). Machines with the same memory but different bandwidth run faster or slower in proportion${h[2] > 400 ? ", so the DGX Spark (273 GB/s) or Ryzen AI Max+ 395 (256 GB/s) run about half as fast" : ""}. macOS can be set to give the GPU more than the default share of memory.</p>
${footer}</div>`;
  return fullDoc(head({ title: `Best local AI models for ${label} (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([[`What is the best local AI model for ${label}?`, answer]]) }), body);
}

// ---------- Best-by-memory hub at /best/ (v3.7: /best/ was a 404) ----------
function bestIndex() {
  const url = `${SITE}/best/`;
  const mk = (gb, ref, kind) => {
    const h = RL.flat.find(x => x[0] === ref);
    const full = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx).filter(x => x.r.tier === "gpu").sort((a, b) => b.m[1] - a.m[1]);
    return { gb, ref, kind, file: kind === "d" ? bestFile(gb).replace("best/", "") : uBestFile(gb).replace("best/", ""), top: full[0], n: full.length };
  };
  const rows = TIERS.map(([gb, ref]) => mk(gb, ref, "d")).concat(UTIERS.map(([gb, ref]) => mk(gb, ref, "u")));
  const d = rows.filter(r => r.kind === "d"), u = rows.filter(r => r.kind === "u");
  const say = r => `${r.gb} GB: ${r.top ? r.top.m[0] + " (" + r.top.r.q + ")" : "small models only"}`;
  const answer = `The biggest local AI model you can run depends mostly on memory. At 8K context and Q4_K_M or better, the largest models that fit fully on a graphics card are ${d.map(say).join("; ")}. On a Mac or other unified-memory PC: ${u.map(say).join("; ")}.`;
  const table = list => `<div class="tablewrap"><table class="ref"><thead><tr><th>Memory</th><th>Reference hardware</th><th>Models that fit</th><th>Largest model that fits</th></tr></thead><tbody>
${list.map(r => `<tr><td><a href="${r.file}">${r.gb} GB${r.kind === "u" ? " unified" : " GPU"}</a></td><td>${esc(r.ref)}</td><td class="num">${r.n}</td><td>${r.top ? `<a href="../${modelFile(r.top.m)}">${esc(r.top.m[0])}</a> ${esc(r.top.r.q)}, ~${RL.fmtTps(r.top.r.tps)} tok/s` : "Small models only"}</td></tr>`).join("\n")}
</tbody></table></div>`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="../index.html">Home</a> / Best models by memory</p>
<h1>Best local AI models by VRAM and unified memory</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check your exact setup</a>
<h2 class="sec">Graphics cards (VRAM)</h2>
${table(d)}
<h2 class="sec">Macs and unified-memory PCs</h2>
${table(u)}
<p class="meta">Assumes ${DEF.ram} GB of system RAM and 8K context. Unified memory counts ~72% of RAM as usable; discrete cards count VRAM minus 0.6 GB.</p>
<p class="links"><a href="no-gpu.html">No GPU (CPU only)</a><a href="coding.html">Best coding models</a><a href="vision.html">Best vision models</a><a href="agentic.html">Best agent models</a><a href="../gpu/index.html">All GPUs</a><a href="../model/index.html">All models</a><a href="../tools/index.html">Local AI tools</a></p>
${footer}</div>`;
  return fullDoc(head({ title: `Best local AI models by VRAM: 8 GB to 512 GB (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([["What is the biggest AI model I can run locally for my VRAM?", answer]]) }), body);
}

// ---------- Best models with no GPU (CPU only, system RAM) (v5.1) ----------
const cpuFile = "best/no-gpu.html";
const CPU_RAM = [16, 32, 64];
function cpuPage() {
  const cpu = RL.flat.find(x => x[3] === "c");
  const url = `${SITE}/${clean(cpuFile)}`;
  const per = CPU_RAM.map(ram => {
    const fit = RL.rank(cpu, ram, DEF.ramBw, DEF.ctx).filter(x => x.r.tier === "cpu");
    const usable = fit.filter(x => x.r.tps >= 5).sort((a, b) => b.m[1] - a.m[1]);
    return { ram, fit, usable, pool: Math.max(0, ram - 6) * 0.9 };
  });
  const p32 = per.find(p => p.ram === 32);
  const fast = p32.usable.slice(0, 3);
  let answer = `Yes, you can run a local AI model without a GPU, using your CPU and system RAM. With ${DEF.ram} GB of dual-channel DDR5 (~${DEF.ramBw} GB/s), ${p32.fit.length} of ${RL.MODELS.length} popular open models fit at Q4_K_M or better (8K context).`;
  if (fast.length) answer += ` The best that still run at a usable 5+ tokens/sec are ${fast.map(x => `${x.m[0]} (${x.r.q}, ${prosTps(x.r.tps)} tok/s)`).join(", ")}.`;
  answer += ` Mixture-of-experts models with few active parameters are the best fit for CPU-only PCs, because speed depends on memory bandwidth, not core count.`;
  const sections = per.map(p => `<h2 class="sec">${p.ram} GB of RAM (about ${p.pool.toFixed(0)} GB free for a model)</h2>
${p.fit.length ? `<div class="tablewrap"><table class="ref"><thead><tr><th>Model</th><th>Best quant</th><th>Memory needed</th><th>Est. speed</th></tr></thead><tbody>
${p.fit.slice(0, 12).map(({ m, r }) => `<tr><td><a href="../${modelFile(m)}">${esc(m[0])}</a><br><span class="meta">${esc(m[4])}</span></td><td class="num">${r.q}</td><td class="num">${r.need.toFixed(1)} GB</td><td class="num">${RL.fmtTps(r.tps)} tok/s · ${RL.speedWord(r.tps)}</td></tr>`).join("\n")}
</tbody></table></div>` : `<p>Only very small models fit.</p>`}`).join("\n");
  const qa = [["Can I run a local LLM without a GPU?", answer],
    ["How much RAM do I need to run AI locally without a GPU?", `16 GB of RAM runs small models such as ${per[0].fit.slice(0, 2).map(x => x.m[0]).join(" and ") || "3B-class models"}. 32 GB runs ${p32.fit.length} models including ${p32.usable.slice(0, 2).map(x => x.m[0]).join(" and ")}. 64 GB fits ${per[2].fit.length} models, but dense models above ~30B run slowly on a CPU.`]];
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="../index.html">Home</a> / <a href="index.html">Best models</a> / No GPU</p>
<h1>Best local AI models with no GPU (CPU only)</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check your exact RAM and CPU</a>
${sections}
<h2 class="sec">${esc(qa[1][0])}</h2><p>${esc(qa[1][1])}</p>
<h2 class="sec">Apps that run on CPU only</h2><p class="links">${TOOLS.filter(t => t.gpu && t.gpu.includes("C") && t.level === "Beginner").map(t => `<a href="../${toolFile(t)}">${esc(t.name)}</a>`).join("")}<a href="../tools/for-beginners.html">Easiest apps for beginners</a></p>
<h2 class="sec">Have a GPU or Mac?</h2><p class="links">${TIERS.slice(0, 6).map(t => `<a href="${t[0]}gb-gpu.html">${t[0]} GB GPU</a>`).join("")}${UTIERS.slice(0, 4).map(t => `<a href="${t[0]}gb-unified-memory.html">${t[0]} GB Mac</a>`).join("")}<a href="index.html">All memory sizes</a></p>
<p class="meta">Speeds assume dual-channel DDR5 at ~${DEF.ramBw} GB/s, with 6 GB of RAM kept for the OS. Older DDR4 PCs (~40-50 GB/s) run about a third slower; prompt processing on a CPU is also much slower than on a GPU.</p>
${footer}</div>`;
  return fullDoc(head({ title: `Best local AI models with no GPU: CPU-only LLMs for 16-64 GB RAM (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq(qa) }), body);
}

// ---------- Best local coding models by VRAM (v5.2) ----------
// Direct answer for "best local coding model for N GB": largest coding-tagged model per memory tier.
const codeModelsFile = "best/coding.html";
function codeModelsPage() {
  const url = `${SITE}/${clean(codeModelsFile)}`;
  const isCode = m => /coding/.test(m[4]);
  const tiers = TIERS.map(([gb, ref]) => [gb, ref, "d"]).concat(UTIERS.filter(t => [32, 64, 128].includes(t[0])).map(([gb, ref]) => [gb, ref, "u"]));
  const per = tiers.map(([gb, ref, kind]) => {
    const h = RL.flat.find(x => x[0] === ref);
    const rows = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx).filter(x => isCode(x.m));
    const full = rows.filter(x => x.r.tier === "gpu").sort((a, b) => b.m[1] - a.m[1]);
    const alt = rows.filter(x => x.r.tier !== "no" && x.r.tps >= 10).sort((a, b) => b.m[1] - a.m[1]);
    return { gb, ref, kind, h, best: full.find(x => x.r.tps >= 10) || full[0] || alt[0], fast: full.filter(x => x.m[2] < x.m[1] * 0.5).sort((a, b) => b.r.tps - a.r.tps)[0], n: full.length };
  }).filter(p => p.best);
  const label = p => p.kind === "u" ? `${p.gb} GB Mac` : `${p.gb} GB GPU`;
  const say = p => `${label(p)}: ${p.best.m[0]} (${p.best.r.q}${p.best.r.tier === "gpu" ? "" : ", " + RL.TIER[p.best.r.tier][0].toLowerCase()}, ~${RL.fmtTps(p.best.r.tps)} tok/s)`;
  const d = per.filter(p => p.kind === "d");
  const answer = `The best local coding model for your PC is the largest coding model that fits in your VRAM at Q4_K_M or better and still runs at 10+ tokens/sec. At 8K context: ${d.map(say).join("; ")}. On a Mac: ${per.filter(p => p.kind === "u").map(say).join("; ")}. Pair it with a free coding agent such as ${listJoin(TOOLS.filter(t => t.cat === "coding").slice(0, 3).map(t => t.name))}.`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="../index.html">Home</a> / <a href="index.html">Best models</a> / Coding</p>
<h1>Best local coding models for your GPU or Mac</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check your exact card</a>
<h2 class="sec">Best coding model by memory size</h2>
<div class="tablewrap"><table class="ref"><thead><tr><th>Memory</th><th>Best coding model</th><th>Quant · memory</th><th>Est. speed</th><th>Fastest MoE coder</th></tr></thead><tbody>
${per.map(p => `<tr><td><a href="${p.kind === "u" ? p.gb + "gb-unified-memory.html" : p.gb + "gb-gpu.html"}">${label(p)}</a><br><span class="meta">${esc(p.ref)}</span></td><td><a href="../${modelFile(p.best.m)}">${esc(p.best.m[0])}</a></td><td class="num">${p.best.r.q} · ${p.best.r.need.toFixed(1)} GB</td><td class="num">${RL.fmtTps(p.best.r.tps)} tok/s</td><td>${p.fast && p.fast.m !== p.best.m ? `<a href="../${modelFile(p.fast.m)}">${esc(p.fast.m[0])}</a> ~${RL.fmtTps(p.fast.r.tps)} tok/s` : "—"}</td></tr>`).join("\n")}
</tbody></table></div>
<p class="links"><a href="vision.html">Best vision (image input) models</a><a href="agentic.html">Best models for agents</a></p>
<h2 class="sec">All coding models</h2><p class="links">${RL.MODELS.filter(isCode).map(m => `<a href="../${modelFile(m)}">${esc(m[0])}</a>`).join("")}</p>
<h2 class="sec">Coding agents that use local models</h2><p class="links">${TOOLS.filter(t => t.cat === "coding").map(t => `<a href="../${toolFile(t)}">${esc(t.name)}</a>`).join("")}<a href="../${codingFile}">Compare coding agents</a></p>
<p class="meta">Agentic coding needs long context; at 32K+ context the KV cache grows, so pick one size smaller or check your card in the tool. Speeds assume ${DEF.ram} GB system RAM.</p>
${footer}</div>`;
  return fullDoc(head({ title: `Best local coding models by VRAM: 8 GB to 96 GB (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([["What is the best local coding model for my GPU?", answer]].concat(d.filter(p => [8, 12, 16, 24].includes(p.gb)).map(p => [`What is the best coding model for ${aGb(p.gb)} GPU?`, `${p.best.m[0]} at ${p.best.r.q} (about ${p.best.r.need.toFixed(1)} GB, ~${RL.fmtTps(p.best.r.tps)} tokens/sec on ${anA(p.ref)} ${p.ref}).`]))) }), body);
}

// ---------- Best local vision (image input) models by VRAM (v5.3) ----------
// Direct answer for "best local vision model for N GB": largest image-input model per memory tier.
const visionFile = "best/vision.html";
function visionPage() {
  const url = `${SITE}/${clean(visionFile)}`;
  const isVis = m => /vision/.test(m[4]) && !/medical/.test(m[4]);
  const tiers = TIERS.map(([gb, ref]) => [gb, ref, "d"]).concat(UTIERS.filter(t => [32, 64, 128].includes(t[0])).map(([gb, ref]) => [gb, ref, "u"]));
  const per = tiers.map(([gb, ref, kind]) => {
    const h = RL.flat.find(x => x[0] === ref);
    const rows = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx).filter(x => isVis(x.m));
    const full = rows.filter(x => x.r.tier === "gpu").sort((a, b) => b.m[1] - a.m[1]);
    const alt = rows.filter(x => x.r.tier !== "no" && x.r.tps >= 10).sort((a, b) => b.m[1] - a.m[1]);
    return { gb, ref, kind, best: full.find(x => x.r.tps >= 10) || full[0] || alt[0], fast: full.filter(x => x.m[2] < x.m[1] * 0.5).sort((a, b) => b.r.tps - a.r.tps)[0] };
  }).filter(p => p.best);
  const label = p => p.kind === "u" ? `${p.gb} GB Mac` : `${p.gb} GB GPU`;
  const say = p => `${label(p)}: ${p.best.m[0]} (${p.best.r.q}${p.best.r.tier === "gpu" ? "" : ", " + RL.TIER[p.best.r.tier][0].toLowerCase()}, ~${RL.fmtTps(p.best.r.tps)} tok/s)`;
  const d = per.filter(p => p.kind === "d");
  const answer = `The best local vision model (one that can read images, screenshots and documents) is the largest image-input model that fits in your VRAM at Q4_K_M or better and still runs at 10+ tokens/sec. At 8K context: ${d.map(say).join("; ")}. On a Mac: ${per.filter(p => p.kind === "u").map(say).join("; ")}. Images add tokens to the context, so leave a little memory spare.`;
  // v9.3: video-input models (note says "video"), answers "local LLM with video input"
  const vids = RL.MODELS.filter(m => isVis(m) && /video/i.test(m[5])).sort((a, b) => a[1] - b[1]);
  const videoAns = vids.length ? `Local models in this list that accept video as well as images: ${vids.map(m => m[0]).join(", ")}. Smallest first; video frames use far more context than a single image, so plan for long-context memory use. Video support also depends on your app: llama.cpp-based apps often handle images only.` : "";
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="../index.html">Home</a> / <a href="index.html">Best models</a> / Vision</p>
<h1>Best local vision models (image input) for your GPU or Mac</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check your exact card</a>
<h2 class="sec">Best vision model by memory size</h2>
<div class="tablewrap"><table class="ref"><thead><tr><th>Memory</th><th>Best vision model</th><th>Quant · memory</th><th>Est. speed</th><th>Fastest MoE option</th></tr></thead><tbody>
${per.map(p => `<tr><td><a href="${p.kind === "u" ? p.gb + "gb-unified-memory.html" : p.gb + "gb-gpu.html"}">${label(p)}</a><br><span class="meta">${esc(p.ref)}</span></td><td><a href="../${modelFile(p.best.m)}">${esc(p.best.m[0])}</a></td><td class="num">${p.best.r.q} · ${p.best.r.need.toFixed(1)} GB</td><td class="num">${RL.fmtTps(p.best.r.tps)} tok/s</td><td>${p.fast && p.fast.m !== p.best.m ? `<a href="../${modelFile(p.fast.m)}">${esc(p.fast.m[0])}</a> ~${RL.fmtTps(p.fast.r.tps)} tok/s` : "—"}</td></tr>`).join("\n")}
</tbody></table></div>
<h2 class="sec">Which local models also take video input?</h2><p>${esc(videoAns)}</p>
<h2 class="sec">All local models with image input</h2><p class="links">${RL.MODELS.filter(isVis).map(m => `<a href="../${modelFile(m)}">${esc(m[0])}</a>`).join("")}</p>
<h2 class="sec">More guides</h2><p class="links"><a href="coding.html">Best coding models</a><a href="no-gpu.html">No GPU (CPU only)</a><a href="index.html">Best models by VRAM</a><a href="../tools/for-beginners.html">Easiest apps for beginners</a></p>
<p class="meta">Speeds are for text generation and assume ${DEF.ram} GB system RAM. Your app must support the model's vision encoder (projector); check the model's page on Hugging Face for a GGUF or MLX build with image support.</p>
${footer}</div>`;
  return fullDoc(head({ title: `Best local vision models by VRAM: 8 GB to 96 GB (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([["What is the best local vision model for my GPU?", answer]].concat(videoAns ? [["Which local AI models can take video input?", videoAns]] : [], d.filter(p => [8, 12, 16, 24].includes(p.gb)).map(p => [`What is the best vision model for ${aGb(p.gb)} GPU?`, `${p.best.m[0]} at ${p.best.r.q} (about ${p.best.r.need.toFixed(1)} GB, ~${RL.fmtTps(p.best.r.tps)} tokens/sec on ${anA(p.ref)} ${p.ref}).`]))) }), body);
}

// ---------- Best local models for agents / tool calling (v8.5) ----------
// Direct answer for "best local model for agents / tool calling on N GB": largest agentic-tagged model per memory tier.
const agentFile = "best/agentic.html";
function agentPage() {
  const url = `${SITE}/${clean(agentFile)}`;
  const isAg = m => /agentic/.test(m[4]);
  const tiers = TIERS.map(([gb, ref]) => [gb, ref, "d"]).concat(UTIERS.filter(t => [32, 64, 128, 512].includes(t[0])).map(([gb, ref]) => [gb, ref, "u"]));
  const per = tiers.map(([gb, ref, kind]) => {
    const h = RL.flat.find(x => x[0] === ref);
    const rows = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx).filter(x => isAg(x.m));
    const full = rows.filter(x => x.r.tier === "gpu").sort((a, b) => b.m[1] - a.m[1]);
    const alt = rows.filter(x => x.r.tier !== "no" && x.r.tps >= 10).sort((a, b) => b.m[1] - a.m[1]);
    return { gb, ref, kind, best: full.find(x => x.r.tps >= 10) || full[0] || alt[0], fast: full.filter(x => x.m[2] < x.m[1] * 0.5).sort((a, b) => b.r.tps - a.r.tps)[0] };
  }).filter(p => p.best);
  const label = p => p.kind === "u" ? `${p.gb} GB Mac` : `${p.gb} GB GPU`;
  const say = p => `${label(p)}: ${p.best.m[0]} (${p.best.r.q}${p.best.r.tier === "gpu" ? "" : ", " + RL.TIER[p.best.r.tier][0].toLowerCase()}, ~${RL.fmtTps(p.best.r.tps)} tok/s)`;
  const d = per.filter(p => p.kind === "d");
  const answer = `The best local model for AI agents and tool calling is the largest agent-tuned model that fits in your VRAM at Q4_K_M or better and still runs at 10+ tokens/sec, because agents make many calls in a row. At 8K context: ${d.map(say).join("; ")}. On a Mac: ${per.filter(p => p.kind === "u").map(say).join("; ")}. Agents use long prompts, so at 32K+ context pick one size smaller.`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="../index.html">Home</a> / <a href="index.html">Best models</a> / Agents</p>
<h1>Best local models for AI agents and tool calling</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check your exact card</a>
<h2 class="sec">Best agent model by memory size</h2>
<div class="tablewrap"><table class="ref"><thead><tr><th>Memory</th><th>Best agent model</th><th>Quant · memory</th><th>Est. speed</th><th>Fastest MoE option</th></tr></thead><tbody>
${per.map(p => `<tr><td><a href="${p.kind === "u" ? p.gb + "gb-unified-memory.html" : p.gb + "gb-gpu.html"}">${label(p)}</a><br><span class="meta">${esc(p.ref)}</span></td><td><a href="../${modelFile(p.best.m)}">${esc(p.best.m[0])}</a></td><td class="num">${p.best.r.q} · ${p.best.r.need.toFixed(1)} GB</td><td class="num">${RL.fmtTps(p.best.r.tps)} tok/s</td><td>${p.fast && p.fast.m !== p.best.m ? `<a href="../${modelFile(p.fast.m)}">${esc(p.fast.m[0])}</a> ~${RL.fmtTps(p.fast.r.tps)} tok/s` : "—"}</td></tr>`).join("\n")}
</tbody></table></div>
<h2 class="sec">All agent-tuned local models</h2><p class="links">${RL.MODELS.filter(isAg).map(m => `<a href="../${modelFile(m)}">${esc(m[0])}</a>`).join("")}</p>
<h2 class="sec">More guides</h2><p class="links"><a href="coding.html">Best coding models</a><a href="vision.html">Best vision models</a><a href="index.html">Best models by VRAM</a><a href="../${codingFile}">Coding agents for local models</a></p>
<p class="meta">"Agent-tuned" means the maker trained or positioned the model for tool use and multi-step tasks. Speeds are for text generation and assume ${DEF.ram} GB system RAM. Your app or engine must support the model's tool-call format.</p>
${footer}</div>`;
  return fullDoc(head({ title: `Best local models for AI agents and tool calling by VRAM (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([["What is the best local model for AI agents and tool calling?", answer]].concat(d.filter(p => [8, 12, 16, 24].includes(p.gb)).map(p => [`What is the best agent model for ${aGb(p.gb)} GPU?`, `${p.best.m[0]} at ${p.best.r.q} (about ${p.best.r.need.toFixed(1)} GB, ~${RL.fmtTps(p.best.r.tps)} tokens/sec on ${anA(p.ref)} ${p.ref}).`]))) }), body);
}

// ---------- Local AI tools directory ----------
const VENDORS = [["N", "NVIDIA"], ["A", "AMD"], ["I", "Intel Arc"], ["M", "Apple Silicon"], ["C", "CPU only"]];
const OSN = { W: "Windows", M: "macOS", L: "Linux" };
const toolFile = t => `tools/${RL.slug(t.name)}.html`;
const vendorOf = h => { const g = RL.HW.find(([, list]) => list.includes(h))[0]; return g.startsWith("NVIDIA") ? "N" : g.startsWith("AMD") ? "A" : g.startsWith("Intel") ? "I" : g.startsWith("Apple") ? "M" : "C"; };
const osText = t => [...t.os].map(c => OSN[c]).join(", ");
const gpuText = t => t.via ? "Uses your engine's GPU support" : VENDORS.filter(([k]) => t.gpu.includes(k)).map(([, n]) => n).join(", ");
const listJoin = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
function toolAnswer(t) {
  let a = `${t.name} is a ${t.open ? "free, open-source" : "free (not open-source)"} ${({ apps: "desktop app", engines: "engine", ui: "chat interface", coding: "coding tool" })[t.cat]} ${t.via ? "that works with AI models running on your own hardware" : "for running AI models on your own hardware"}. It runs on ${listJoin([...t.os].map(c => OSN[c]))}.`;
  if (t.via) a += ` It doesn't run models itself; it connects to an engine such as Ollama or LM Studio, which uses your GPU.`;
  else a += ` It supports ${listJoin(VENDORS.filter(([k]) => t.gpu.includes(k) && k !== "C").map(([, n]) => n + " GPUs"))}${t.gpu.includes("C") ? ", and can also run on the CPU alone" : ""}.`;
  return a + ` Best for: ${t.best.charAt(0).toLowerCase() + t.best.slice(1)}.`;
}
function toolsTable(list, rel) {
  return `<div class="tablewrap"><table class="ref"><thead><tr><th>Tool</th><th>Best for</th><th>GPUs</th><th>Runs on</th><th>Level</th></tr></thead><tbody>
${list.map(t => `<tr data-gpu="${t.via ? "NAIMC" : t.gpu}"><td><a href="${rel}${toolFile(t)}">${esc(t.name)}</a><br><span class="meta">${t.open ? "Open source" : "Free, closed source"}</span></td><td>${esc(t.best)}</td><td>${esc(gpuText(t))}</td><td>${esc(osText(t))}</td><td>${esc(t.level)}</td></tr>`).join("\n")}
</tbody></table></div>`;
}
const toolsFaq = [
  ["What is the easiest way to run an AI model locally?", "For most people, a desktop app like LM Studio or Jan, or Ollama if you are comfortable with one command in a terminal. All three are free and run on Windows, macOS and Linux."],
  // v4.3: AMD and coding answers are generated from TOOLS so they stay current as the directory grows
  ["What is the best local AI tool for AMD GPUs?", `${listJoin(TOOLS.filter(t => !t.via && t.gpu.includes("A") && !["vLLM", "SGLang"].includes(t.name)).map(t => t.name))} all run models on AMD GPUs; LM Studio and Jan are the easiest to start with. On Linux servers, vLLM and SGLang also support AMD.`],
  ["What is the fastest way to run models on a Mac?", "MLX LM, Apple's framework for M-series chips, is usually fastest. LM Studio can use MLX too, and Ollama and llama.cpp use Apple's Metal GPU support."],
  ["Can I use a local model for coding?", `Yes. ${listJoin(TOOLS.filter(t => t.cat === "coding").map(t => t.name))} can all connect to a local engine like Ollama or LM Studio instead of a paid API. Agent-style coding works best with a capable model, roughly 24B parameters or more.`]
];
function toolsIndex() {
  const url = `${SITE}/tools/`;
  const body = `<div class="wrap">${topbar("../")}
<h1>Local AI tools</h1>
<p class="lede">Free apps for running AI models on your own computer, sorted by what they do and which GPUs they support. Not sure your hardware can handle a model? <a href="../index.html">Check your GPU first</a>.</p>
<p class="links">${VPAGES.map(v => `<a href="for-${v[1]}.html">Best apps for ${esc(v[2])}</a>`).join("")}${OPAGES.map(o => `<a href="for-${o[1]}.html">Best apps for ${esc(o[2])}</a>`).join("")}<a href="for-coding.html">Best coding agents</a><a href="open-source.html">Open-source tools</a><a href="for-beginners.html">Easiest apps for beginners</a>${COMPARE.map(c => `<a href="${clean(cmpFile(c)).replace("tools/", "")}.html">${esc(c[0])} vs ${esc(c[1])}</a>`).join("")}</p>
<div class="summary" id="vf"><button class="chip" data-v="all" data-on="1">All GPUs</button>${VENDORS.map(([k, n]) => `<button class="chip" data-v="${k}" data-on="0">${n}</button>`).join("")}</div>
${CATEGORIES.map(([id, name, blurb]) => `<h2 class="sec">${esc(name)}</h2><p class="meta">${esc(blurb)}</p>${toolsTable(TOOLS.filter(t => t.cat === id), "../")}`).join("\n")}
<div class="sponsor"><span>Make a local-AI tool? Featured listings are opening soon.</span><span>Featured spot</span></div>
<section class="notes"><div><h2>Common questions</h2>${toolsFaq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join("")}</div></section>
${footer}</div>
<script>document.getElementById("vf").addEventListener("click",e=>{const b=e.target.closest(".chip");if(!b)return;const v=b.dataset.v;document.querySelectorAll("#vf .chip").forEach(c=>c.dataset.on=c===b?"1":"0");document.querySelectorAll("tr[data-gpu]").forEach(r=>{r.hidden=v!=="all"&&!r.dataset.gpu.includes(v)})});</script>`;
  return fullDoc(head({ title: `Local AI tools: apps to run AI models on your PC or Mac | ${BRAND}`, desc: "Free apps for running AI models locally (Ollama, LM Studio, Jan, llama.cpp, vLLM, MLX and more), sorted by what they do and which GPUs they support.", url, ld: faq(toolsFaq) }), body);
}
function toolPage(t) {
  const answer = toolAnswer(t);
  const url = `${SITE}/${clean(toolFile(t))}`;
  const same = TOOLS.filter(x => x.cat === t.cat && x !== t);
  const hw = t.via ? [] : gpus.filter(h => t.gpu.includes(vendorOf(h)));
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="index.html">Local AI tools</a> / ${esc(t.name)}</p>
<h1>${esc(t.name)}: what it is and what it runs on</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="${esc(t.url)}" rel="noopener">Visit ${esc(t.name)}</a>
<div class="tablewrap"><table class="ref"><tbody>
<tr><th>Type</th><td>${esc(CATEGORIES.find(c => c[0] === t.cat)[1])}</td></tr>
<tr><th>Open source</th><td>${t.open ? "Yes" : "No (free to use)"}</td></tr>
<tr><th>Operating systems</th><td>${esc(osText(t))}</td></tr>
<tr><th>GPU support</th><td>${esc(gpuText(t))}</td></tr>
<tr><th>Skill level</th><td>${esc(t.level)}</td></tr>
<tr><th>Notes</th><td>${esc(t.note)}</td></tr>
</tbody></table></div>
<h2 class="sec">Which models can you run with ${esc(t.name)}?</h2>
<p class="meta">That depends on your graphics card's memory, not the app. ${hw.length ? "Pick your hardware:" : `<a href="../index.html">Check your GPU</a> to see which models fit.`}</p>
${hw.length ? `<p class="links">${hw.map(h => `<a href="../${gpuFile(h)}">${esc(h[0])}</a>`).join("")}</p>` : ""}
${cmpFor(t).length ? `<h2 class="sec">Compare</h2><p class="links">${cmpFor(t).map(c => `<a href="${clean(cmpFile(c)).replace("tools/", "")}.html">${esc(c[0])} vs ${esc(c[1])}</a>`).join("")}</p>` : ""}
${same.length ? `<h2 class="sec">Similar tools</h2><p class="links">${same.map(x => `<a href="${RL.slug(x.name)}.html">${esc(x.name)}</a>`).join("")}${t.cat === "coding" ? `<a href="for-coding.html">Best local coding agents</a>` : ""}</p>` : ""}
${footer}</div>`;
  return fullDoc(head({ title: `${t.name}: local AI ${({ apps: "app", engines: "engine", ui: "interface", coding: "coding tool" })[t.cat]}, GPU support and requirements | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([[`What is ${t.name} and which GPUs does it support?`, answer]]) }), body);
}

// ---------- Tool comparison pages (v5.6) ----------
// "X vs Y" is a common search; each page opens with a direct, quotable verdict, then a side-by-side table generated from TOOLS.
const COMPARE = [
  ["Ollama", "LM Studio", "Pick LM Studio if you want a desktop app with a model browser and a chat window and no command line. Pick Ollama if you want a lightweight engine you run with one command and a local API that chat apps and coding agents connect to. Both run the same kinds of quantized models, so speed on the same GPU is similar."],
  ["Ollama", "llama.cpp", "Ollama is the easier choice: one command downloads and runs a model, and it manages models for you. llama.cpp is the lower-level engine in the same GGUF family; it gives finer control over quantization, context and server flags and usually supports brand-new models first, but takes more setup."],
  ["LM Studio", "Jan", "Both are beginner-friendly desktop chat apps for Windows, macOS and Linux. Choose Jan if you want an open-source app; choose LM Studio if you want its polished model browser and hardware-fit hints (it is free but closed source)."],
  ["LM Studio", "GPT4All", "Both are beginner-friendly desktop chat apps for Windows, macOS and Linux. Choose GPT4All if you want an open-source app with a built-in way to chat with your own documents; choose LM Studio if you want its larger model browser, hardware-fit hints and Intel Arc support, and don't mind closed source."],
  ["Ollama", "vLLM", "Pick Ollama for one person on a desktop or laptop: it installs on Windows, macOS and Linux, runs quantized GGUF models with one command and can spill to system RAM when VRAM runs short. Pick vLLM to serve many users or agents at once from a Linux server with NVIDIA or AMD GPUs: it batches requests for much higher total throughput, but the model has to fit in GPU memory and setup takes more work."],
  ["llama.cpp", "vLLM", "Pick llama.cpp to run a model on your own PC or Mac: it builds on Windows, macOS and Linux, runs quantized GGUF files on NVIDIA, AMD, Intel Arc, Apple Silicon or CPU, and can split a model between VRAM and system RAM. Pick vLLM to serve many users or agents at once from a Linux server with NVIDIA or AMD GPUs: it batches requests for much higher total throughput, but the whole model has to fit in GPU memory."],
  ["Ollama", "Jan", "Pick Jan if you want a ChatGPT-style desktop app with a chat window and no command line; it also supports Intel Arc GPUs. Pick Ollama if you mainly want a lightweight engine with one-command model downloads and a local API that chat apps and coding agents connect to. Both run quantized GGUF models on Windows, macOS and Linux with NVIDIA, AMD, Apple Silicon or CPU."], // v6.0
  ["LM Studio", "llama.cpp", "Pick LM Studio if you want a free desktop app with a model browser, a chat window and hardware-fit hints, and no command line; it runs llama.cpp under the hood (plus MLX on Apple Silicon). Pick llama.cpp if you want the open-source engine itself: full control over quantization, context and server flags, the earliest support for new models, and a scriptable local server. Speed on the same GPU is similar because the engine is the same."], // v6.1
  ["Jan", "GPT4All", "Both are free, open-source desktop chat apps for Windows, macOS and Linux that run models offline. Pick GPT4All if your main goal is chatting with your own documents: it has a built-in way to search local files. Pick Jan if you want a ChatGPT-style app that can also connect to cloud APIs and supports Intel Arc GPUs. Both run GGUF models, so speed on the same GPU is similar."], // v6.2
  ["Ollama", "GPT4All", "Pick GPT4All if you want a ChatGPT-style desktop app with no command line and a built-in way to chat with your own documents. Pick Ollama if you want a lightweight engine with one-command model downloads and a local API that chat apps and coding agents connect to. Both are free and open source, run quantized GGUF models on Windows, macOS and Linux with NVIDIA, AMD, Apple Silicon or CPU, so speed on the same GPU is similar."], // v6.3
  ["Continue", "Cline", "Pick Continue if you want tab autocomplete and chat inside VS Code or JetBrains; a small, fast local model is enough for completions. Pick Cline if you want an autonomous coding agent in VS Code that plans multi-step tasks, edits files and runs terminal commands with your approval; agent work needs a capable local model, ideally 24B+, with a long context window. Both connect to Ollama and LM Studio."], // v6.4
  ["Cline", "Aider", "Pick Cline if you work in VS Code and want an autonomous agent that plans multi-step tasks, edits files and runs terminal commands with your approval. Pick Aider if you prefer the terminal: it pair-programs on the files you add to the chat and commits each change to git, so every edit is easy to review or undo. Both connect to Ollama or any OpenAI-compatible local server; multi-file work needs a capable local model, ideally 24B+, with a long context window."], // v6.5
  ["Open WebUI", "AnythingLLM", "Pick AnythingLLM if you want a desktop app you install like any other program, with document chat and simple agents built in; it can run models with its own engine or connect to Ollama and LM Studio. Pick Open WebUI if you want a ChatGPT-style interface in your browser for Ollama or any OpenAI-compatible server, which you host yourself and can open from other devices on your network. Neither changes which models fit: that is set by your GPU memory and the engine you use."], // v6.6
  ["Open WebUI", "LM Studio", "Pick LM Studio if you want one free desktop app that downloads models, runs them on your GPU and gives you a chat window, with no other software to set up. Pick Open WebUI if you want a ChatGPT-style interface in your browser that you host yourself and can open from other devices on your network; it does not run models itself, so you pair it with an engine such as Ollama, or with LM Studio's local server. Open WebUI is open source; LM Studio is free to use but closed source. Neither changes which models fit: that is set by your GPU memory and the engine doing the work."], // v6.7
  ["vLLM", "SGLang", "Both are Linux serving engines for NVIDIA and AMD GPUs that expose an OpenAI-compatible API, and both are built to serve many requests at once rather than one person chatting on a desktop. Pick vLLM if you want the most widely used option with the broadest model and hardware support and the largest community. Pick SGLang if your workload reuses long shared prompts (agents, multi-turn chat, batch jobs) or needs fast structured JSON output, where its prefix caching tends to help. For a single PC or Mac, use Ollama, LM Studio or llama.cpp instead."], // v6.8
  ["Ollama", "Open WebUI", "They do different jobs and are often used together. Ollama is the engine: it downloads models and runs them on your GPU, CPU or Apple Silicon, and serves a local API. Open WebUI is a ChatGPT-style interface in your browser that connects to Ollama (or any OpenAI-compatible server) and adds chat history, document chat and multiple users; it does no GPU work itself. Use Ollama alone if the command line or another app is enough; add Open WebUI on top if you want a full chat interface."],  // v7.0
  ["LM Studio", "AnythingLLM", "Both are beginner-friendly desktop apps for Windows, macOS and Linux that run models offline. Pick LM Studio if you mainly want to browse, download and chat with models: it has the larger model browser, hardware-fit hints and Intel Arc support. Pick AnythingLLM if you mainly want to chat with your own documents or build simple agents: it has those built in and can run models with its own engine or connect to LM Studio or Ollama, so many people use the two together. Neither changes which models fit: that is set by your GPU memory."], // v7.1
  ["OpenCode", "Aider", "Both are free, open-source terminal coding tools for Windows, macOS and Linux that can run on a local model through Ollama or any OpenAI-compatible server. Pick Aider if you want a pair programmer that edits only the files you add to the chat and commits each change to git, so every edit is easy to review or undo. Pick OpenCode if you want a more autonomous agent that explores the project, edits files and runs commands on its own. Either way, multi-file work needs a capable local model, ideally 24B+, with a long context window."], // v6.9
  ["Ollama", "MLX LM", "Pick Ollama if you want the simplest setup: one command downloads and runs a model, it works the same on Mac, Windows and Linux, and its local API is what most chat apps and coding agents connect to. Pick MLX LM if you only use an Apple Silicon Mac and want to squeeze out the most speed: it is built on Apple's MLX framework for M-series chips, but it is a Python command-line tool that takes a little more setup. Either way, what fits is set by your Mac's unified memory, and speed mostly by its memory bandwidth."], // v7.2
  ["Codex CLI", "OpenCode", "Both are free, open-source terminal coding agents for Windows, macOS and Linux that can work on a local model instead of a paid cloud API. Pick Codex CLI if you want OpenAI's agent with a one-flag local mode: run codex --oss (or ollama launch codex) and it uses a model served by Ollama. Pick OpenCode if you want a provider-neutral agent that connects to Ollama or other local servers as easily as to cloud APIs. Either way the agent does no GPU work itself; it needs a tool-capable local model, ideally 24B+, with a long context window (Codex asks for 64K+)."], // v7.4
  ["Jan", "AnythingLLM", "Both are desktop apps for Windows, macOS and Linux that run models offline, so beginners can pick either. Pick Jan if you want a simple ChatGPT-style chat app that can also connect to cloud APIs and supports Intel Arc GPUs. Pick AnythingLLM if you mainly want to chat with your own documents or build simple agents: it has those built in and can use its own engine or connect to Ollama or LM Studio. Neither changes which models fit: that is set by your GPU memory."], // v7.5
  ["Local Code", "LM Studio Bionic", "Both are beginner-friendly desktop AI agent apps that run open models on your own machine and can work on code projects. Pick Local Code if you have an Apple Silicon Mac (M1 or later, macOS 26) and want a free, open-source app with a curated set of models tuned for Macs, from Qwen 3.8 27B on 16 GB of unified memory up to DeepSeek V4.1 Flash on 64 GB+. Pick LM Studio Bionic if you are on Windows, or want to run any model you can load in LM Studio; it is free to use but closed source. Either way, which models fit is set by your GPU memory or your Mac's unified memory."], // v7.3
  ["Ollama", "LocalAI", "Both run models on your own machine behind a local API that apps can call. Pick Ollama if you mainly want to chat with text and vision models: it installs like a normal app on Windows, macOS and Linux, downloads a model with one command, and most chat apps and coding agents connect to it directly. Pick LocalAI if you want a drop-in replacement for the OpenAI API that also covers image generation, speech-to-text and text-to-speech; it usually runs as a server in Docker and takes more setup. Either way, which models fit is set by your GPU memory."], // v7.6
  ["KoboldCpp", "Ollama", "Both run quantized GGUF models on Windows, macOS and Linux with NVIDIA, AMD, Apple Silicon or CPU, so speed on the same GPU is similar. Pick KoboldCpp for story writing and role-play: built on llama.cpp, it is a single download with no installer, and it opens its own browser interface with creative-writing features. Pick Ollama for everyday chat and as a background engine: one command downloads and runs a model, and most chat apps and coding agents connect to its local API. Either way, which models fit is set by your GPU memory."], // v7.7
  ["Text Generation WebUI", "KoboldCpp", "Both are free, open-source local AI apps for Windows, macOS and Linux that run on NVIDIA, AMD, Apple Silicon or CPU and open a chat interface in your browser. Pick KoboldCpp if you want the simplest start: it is a single download built on llama.cpp that runs GGUF models, and it is popular for story writing and role-play. Pick Text Generation WebUI (oobabooga) if you want to try many model formats and engines from one interface, with lots of sampling and loading options to tune. On the same GPU and GGUF file, speed is similar."], // v7.8
  ["Pi", "OpenCode", "Both are terminal coding agents for Windows, macOS and Linux that can work on a local model through Ollama, LM Studio or llama.cpp instead of a paid cloud API. Pick Pi if you want a small, minimal agent that you extend yourself: it leaves out features like sub-agents and plan mode on purpose, and connects directly to a llama.cpp router server. Pick OpenCode if you want a fuller agent that is ready to use without building your own setup. Pi has no built-in permission system, so run it in a container if you want isolation. Either way the agent does no GPU work itself; it needs a capable, tool-using local model with a long context window."], // v8.7
  ["MiMo Code", "OpenCode", "MiMo Code is Xiaomi's fork of OpenCode, so the two work much the same way: both are terminal coding agents for Windows, macOS and Linux that can run on a local model. Pick OpenCode if you want the original, provider-neutral agent that connects to Ollama or other local servers as easily as to cloud APIs. Pick MiMo Code if you want Xiaomi's version tuned for long, multi-step coding tasks; it defaults to Xiaomi's hosted MiMo models, so for local use you add a custom OpenAI-compatible provider pointing at Ollama, LM Studio or llama.cpp, and on macOS its README recommends iTerm2 over Terminal.app. Either way the agent does no GPU work itself; it needs a capable, tool-using local model with a long context window."], // v9.0
  ["LM Studio", "MLX LM", "On an Apple Silicon Mac you don't have to choose much: LM Studio can run models with Apple's MLX engine as well as llama.cpp. Pick LM Studio if you want a free desktop app with a model browser, a chat window and hardware-fit hints, and no command line; it also runs on Windows and Linux. Pick MLX LM if you want Apple's open-source MLX engine itself as a Python command-line tool, for scripting, fine-tuning or serving a local API with no app in between; it only runs on M-series Macs. Either way, what fits is set by your Mac's unified memory, and speed mostly by its memory bandwidth."], // v9.4
  ["Cline", "OpenCode", "Both are coding agents for Windows, macOS and Linux that plan multi-step tasks, edit files and run commands, and both can work on a local model through Ollama or LM Studio instead of a paid cloud API. Pick Cline if you work in VS Code and want to review and approve each step from inside the editor. Pick OpenCode if you prefer the terminal or use a different editor: it runs as a command-line agent next to any editor. Either way the agent does no GPU work itself; it needs a capable, tool-using local model, ideally 24B+, with a long context window."], // v7.9
];
const cmpFile = ([a, b]) => `tools/${RL.slug(a)}-vs-${RL.slug(b)}.html`;
const tByName = n => TOOLS.find(t => t.name === n);
const cmpFor = t => COMPARE.filter(c => c[0] === t.name || c[1] === t.name);
function comparePage(c) {
  const [a, b] = [tByName(c[0]), tByName(c[1])];
  const url = `${SITE}/${clean(cmpFile(c))}`;
  const lic = t => t.open ? "free and open source" : "free but not open source";
  const answer = `${a.name} vs ${b.name}: ${a.open === b.open ? `both are ${lic(a)}` : `${a.name} is ${lic(a)} and ${b.name} is ${lic(b)}`}. ${c[2]}`;
  const row = (label, f) => `<tr><th>${label}</th><td>${esc(f(a))}</td><td>${esc(f(b))}</td></tr>`;
  const ref = gpus.find(h => h[0] === "RTX 4070");
  const fit = ref && RL.rank(ref, DEF.ram, DEF.ramBw, DEF.ctx).filter(x => x.r.tier === "gpu" && x.r.tps >= 10).sort((x, y) => y.m[2] - x.m[2] || y.m[1] - x.m[1])[0];
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="index.html">Local AI tools</a> / ${esc(a.name)} vs ${esc(b.name)}</p>
<h1>${esc(a.name)} vs ${esc(b.name)}: which should you use?</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check which models your GPU can run</a>
<div class="tablewrap"><table class="ref"><thead><tr><th></th><th><a href="${RL.slug(a.name)}.html">${esc(a.name)}</a></th><th><a href="${RL.slug(b.name)}.html">${esc(b.name)}</a></th></tr></thead><tbody>
${row("Type", t => CATEGORIES.find(x => x[0] === t.cat)[1])}
${row("Best for", t => t.best)}
${row("Open source", t => t.open ? "Yes" : "No (free to use)")}
${row("Operating systems", osText)}
${row("GPU support", gpuText)}
${row("Skill level", t => t.level)}
${row("Notes", t => t.note)}
</tbody></table></div>
<h2 class="sec">Does the app change which models you can run?</h2>
<p class="meta">Not much. What fits is set by your GPU's memory${fit ? `: for example, on a 12 GB RTX 4070 the largest model that runs fully on the GPU at 10+ tokens/s is ${esc(fit.m[0])} (${fit.r.q}, ${fit.r.need.toFixed(1)} GB), in either tool` : ""}. <a href="../gpu/index.html">Pick your GPU</a> to see your list.</p>
<h2 class="sec">More comparisons</h2><p class="links">${COMPARE.filter(x => x !== c).map(x => `<a href="${clean(cmpFile(x)).replace("tools/", "")}.html">${esc(x[0])} vs ${esc(x[1])}</a>`).join("")}<a href="for-beginners.html">Easiest apps for beginners</a><a href="index.html">All local AI tools</a></p>
${footer}</div>`;
  return fullDoc(head({ title: `${a.name} vs ${b.name}: which local AI tool should you use? | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([[`Should I use ${a.name} or ${b.name}?`, answer]]) }), body);
}

// ---------- Best local AI apps by GPU brand (v2.0) ----------
const VPAGES = [["N", "nvidia", "NVIDIA GPUs"], ["A", "amd", "AMD GPUs"], ["I", "intel-arc", "Intel Arc GPUs"], ["M", "mac", "Apple Silicon Macs"]];
const vendorFile = v => `tools/for-${v[1]}.html`;
function vendorPage(v) {
  const [k, , label] = v;
  const direct = TOOLS.filter(t => !t.via && t.gpu.includes(k));
  const front = TOOLS.filter(t => t.via);
  const easy = direct.filter(t => t.level === "Beginner");
  const url = `${SITE}/${clean(vendorFile(v))}`;
  let answer = `${direct.length} free local AI tools run models directly on ${label}: ${listJoin(direct.map(t => t.name))}.`;
  if (easy.length) answer += ` The easiest to start with are ${listJoin(easy.map(t => t.name))}.`;
  if (k === "M") answer += ` MLX LM is usually the fastest on M-series chips.`;
  if (k === "A") answer += ` On Linux servers, vLLM and SGLang also support AMD.`;
  answer += ` Chat interfaces and coding agents such as ${listJoin(front.slice(0, 3).map(t => t.name))} work on any GPU because they connect to one of these engines.`;
  const hw = gpus.filter(h => vendorOf(h) === k);
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="index.html">Local AI tools</a> / For ${esc(label)}</p>
<h1>Best local AI apps for ${esc(label)}</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check which models your GPU can run</a>
<h2 class="sec">Runs models on ${esc(label)}</h2>${toolsTable(direct, "../")}
<h2 class="sec">Works with any engine above</h2>${toolsTable(front, "../")}
${hw.length ? `<h2 class="sec">What can my ${esc(label.replace(/s$/, ""))} run?</h2><p class="links">${hw.map(h => `<a href="../${gpuFile(h)}">${esc(h[0])}</a>`).join("")}</p>` : ""}
<h2 class="sec">Other hardware</h2><p class="links">${VPAGES.filter(x => x !== v).map(x => `<a href="for-${x[1]}.html">${esc(x[2])}</a>`).join("")}${OPAGES.map(x => `<a href="for-${x[1]}.html">${esc(x[2])}</a>`).join("")}</p>
${footer}</div>`;
  return fullDoc(head({ title: `Best local AI apps for ${label} (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([[`What is the best local AI app for ${label}?`, answer]]) }), body);
}

// ---------- Best local AI apps by operating system (v4.4) ----------
const OPAGES = [["W", "windows", "Windows"], ["L", "linux", "Linux"]];
const osFile = o => `tools/for-${o[1]}.html`;
function osPage(o) {
  const [k, , label] = o;
  const list = TOOLS.filter(t => t.os.includes(k));
  const run = list.filter(t => !t.via), front = list.filter(t => t.via);
  const easy = run.filter(t => t.level === "Beginner");
  const url = `${SITE}/${clean(osFile(o))}`;
  let answer = `${run.length} free local AI tools run models on ${label}: ${listJoin(run.map(t => t.name))}.`;
  if (easy.length) answer += ` The easiest to start with are ${listJoin(easy.map(t => t.name))}.`;
  if (k === "L") answer += ` For serving models to many users, vLLM and SGLang are the usual choices on Linux.`;
  if (front.length) answer += ` ${listJoin(front.map(t => t.name))} also run on ${label} and connect to one of these engines.`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="index.html">Local AI tools</a> / For ${esc(label)}</p>
<h1>Best local AI apps for ${esc(label)}</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check which models your GPU can run</a>
<h2 class="sec">Runs models on ${esc(label)}</h2>${toolsTable(run, "../")}
${front.length ? `<h2 class="sec">Chat interfaces and coding agents for ${esc(label)}</h2>${toolsTable(front, "../")}` : ""}
<h2 class="sec">By GPU or system</h2><p class="links">${VPAGES.map(x => `<a href="for-${x[1]}.html">${esc(x[2])}</a>`).join("")}${OPAGES.filter(x => x !== o).map(x => `<a href="for-${x[1]}.html">${esc(x[2])}</a>`).join("")}</p>
${footer}</div>`;
  return fullDoc(head({ title: `Best local AI apps for ${label} (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([[`What is the best app to run AI models locally on ${label}?`, answer]]) }), body);
}

// ---------- Open-source local AI tools (v4.6) ----------
// Direct answer for "open source alternative to LM Studio" / "best open-source local AI app".
const osrcFile = "tools/open-source.html";
function openSourcePage() {
  const list = TOOLS.filter(t => t.open), closed = TOOLS.filter(t => !t.open);
  const easyApps = list.filter(t => t.cat === "apps" && t.level === "Beginner");
  const url = `${SITE}/${clean(osrcFile)}`;
  let answer = `${list.length} of the ${TOOLS.length} local AI tools in the RunsLocal directory are open source: ${listJoin(list.map(t => t.name))}.`;
  if (easyApps.length) answer += ` The easiest open-source desktop apps are ${listJoin(easyApps.map(t => t.name))}; Ollama and llama.cpp are the open-source engines most other tools build on.`;
  if (closed.length) answer += ` ${listJoin(closed.map(t => t.name))} ${closed.length === 1 ? "is" : "are"} free to use but not open source.`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="index.html">Local AI tools</a> / Open source</p>
<h1>Best open-source local AI apps</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check which models your GPU can run</a>
${CATEGORIES.map(([c, label]) => { const l = list.filter(t => t.cat === c); return l.length ? `<h2 class="sec">${esc(label)}</h2>${toolsTable(l, "../")}` : ""; }).join("\n")}
<h2 class="sec">More guides</h2><p class="links">${VPAGES.map(x => `<a href="for-${x[1]}.html">${esc(x[2])}</a>`).join("")}${OPAGES.map(x => `<a href="for-${x[1]}.html">${esc(x[2])}</a>`).join("")}<a href="for-coding.html">Coding agents</a><a href="for-beginners.html">For beginners</a></p>
${footer}</div>`;
  return fullDoc(head({ title: `Best open-source local AI apps (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([["What is the best open-source app to run AI models locally?", answer], ["Is LM Studio open source?", closed.some(t => t.name === "LM Studio") ? "No. LM Studio is free to use but not open source. Open-source alternatives include " + listJoin(easyApps.map(t => t.name)) + "." : "Yes."]]) }), body);
}

// ---------- Easiest local AI apps for beginners (v5.0) ----------
// Direct answer for "easiest way to run AI locally" / "best local AI app for beginners", with a starter model per common setup.
const beginFile = "tools/for-beginners.html";
const BEGIN_REF = ["RTX 4060", "RTX 3060 12GB", "M4 16GB"];
function beginnersPage() {
  const list = TOOLS.filter(t => t.level === "Beginner");
  const apps = list.filter(t => t.cat === "apps"), eng = list.filter(t => t.cat !== "apps");
  const url = `${SITE}/${clean(beginFile)}`;
  const picks = BEGIN_REF.map(n => gpus.find(h => h[0] === n)).filter(Boolean).map(h => {
    const fit = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx).filter(x => x.r.tier === "gpu" && x.r.tps >= 10).sort((a, b) => b.m[2] - a.m[2] || b.m[1] - a.m[1])[0];
    return { h, fit };
  }).filter(p => p.fit);
  let answer = `The easiest way to run AI models on your own computer is a free desktop app: ${listJoin(apps.map(t => t.name))} let you download a model and chat in a few clicks, with no command line, on Windows, macOS and Linux.`;
  if (eng.length) answer += ` ${listJoin(eng.map(t => t.name))} ${eng.length === 1 ? "is" : "are"} the easiest ${eng.length === 1 ? "engine" : "engines"} if you are comfortable typing one command.`;
  if (picks.length) answer += ` A good first model: ${picks.map(p => `${p.fit.m[0]} on ${aGb(p.h[1])} ${p.h[3] === "u" ? "Mac" : "GPU"} (${p.h[0]}, about ${RL.fmtTps(p.fit.r.tps)} tokens/s)`).join("; ")}.`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="index.html">Local AI tools</a> / For beginners</p>
<h1>Easiest local AI apps for beginners</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check which models your computer can run</a>
<h2 class="sec">Beginner-friendly apps and engines</h2>${toolsTable(list, "../")}
<h2 class="sec">Next steps</h2><p class="links"><a href="index.html">All local AI tools</a><a href="open-source.html">Open-source tools</a>${VPAGES.map(x => `<a href="for-${x[1]}.html">${esc(x[2])}</a>`).join("")}<a href="../best/index.html">Best models by memory size</a></p>
${footer}</div>`;
  return fullDoc(head({ title: `Easiest local AI apps for beginners (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([["What is the easiest way to run AI models locally?", answer], ["Do I need to use the command line to run a local AI model?", `No. ${listJoin(apps.map(t => t.name))} are desktop apps with a built-in model browser and chat window.`]]) }), body);
}

// ---------- Best local AI coding agents (v4.5) ----------
// Direct answer for "best local coding agent", paired with the largest coding model per common GPU.
const codingFile = "tools/for-coding.html";
const CODE_REF = ["RTX 4060 Ti 16GB", "RTX 4090", "RTX 5090"];
function codingPage() {
  const list = TOOLS.filter(t => t.cat === "coding");
  const url = `${SITE}/${clean(codingFile)}`;
  const pairs = CODE_REF.map(n => gpus.find(h => h[0] === n)).filter(Boolean).map(h => {
    const fit = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx).filter(x => x.r.tier === "gpu" && /coding/.test(x.m[4])).sort((a, b) => b.m[1] - a.m[1])[0];
    return { h, fit };
  }).filter(p => p.fit);
  // v8.7: count only open-source agents that connect to an engine; self-contained ones (own model, narrower OS support) get their own sentence
  const conn = list.filter(t => t.via && t.open), own = list.filter(t => !conn.includes(t));
  let answer = `${conn.length} free, open-source coding agents can use a model running on your own GPU instead of a paid API: ${listJoin(conn.map(t => t.name))}. They connect to a local engine such as Ollama, LM Studio or llama.cpp, and run on Windows, macOS and Linux.`;
  if (own.length) answer += ` ${listJoin(own.map(t => `${t.name} (${t.open ? "open source" : "free, closed source"}; ${listJoin([...t.os].map(c => OSN[c]))})`))} set up their own local model instead.`;
  if (pairs.length) answer += ` The model matters more than the agent: ${pairs.map(p => `on ${aGb(p.h[1])} GPU (${p.h[0]}) the largest coding model that fits is ${p.fit.m[0]}`).join("; ")}.`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="index.html">Local AI tools</a> / For coding</p>
<h1>Best local AI coding agents</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check which coding models your GPU can run</a>
<h2 class="sec">Coding agents that work with local models</h2>${toolsTable(list, "../")}
<h2 class="sec">Engines to run the model</h2>${toolsTable(TOOLS.filter(t => !t.via && t.level === "Beginner"), "../")}
<h2 class="sec">Best coding model by GPU</h2><p class="links">${gpus.filter(h => h[3] === "d").slice(0, 12).map(h => `<a href="../${gpuFile(h)}">${esc(h[0])}</a>`).join("")}<a href="../best/index.html">Best models by memory size</a><a href="../${codeModelsFile}">Best coding models by VRAM</a></p>
${footer}</div>`;
  return fullDoc(head({ title: `Best local AI coding agents that run with your own GPU (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([["What is the best coding agent for local models?", answer]]) }), body);
}

// ---------- All models index (v3.5) ----------
// /model/ was a 404 (crawlers and people try /models); one table of every model with its Q4 memory need.
function modelsIndex() {
  const url = `${SITE}/model/`;
  const rows = RL.MODELS.map(m => {
    const q4 = m[1] * 4.85 / 8 + m[3] + RL.OVERHEAD;
    const card = gpus.filter(h => h[3] === "d" && RL.evaluate(m, h, DEF.ram, DEF.ramBw, DEF.ctx).tier === "gpu").sort((a, b) => a[1] - b[1] || a[2] - b[2])[0];
    const uni = gpus.filter(h => h[3] === "u" && RL.evaluate(m, h, DEF.ram, DEF.ramBw, DEF.ctx).tier === "gpu").sort((a, b) => a[1] - b[1] || a[2] - b[2])[0];
    return { m, q4, fit: card ? `${card[1]} GB GPU (${card[0]})` : uni ? `${uni[1]} GB unified (${uni[0]})` : "Multi-GPU server" };
  }).sort((a, b) => a.q4 - b.q4);
  const small = rows.filter(x => x.q4 <= 8 - 0.6), mid = rows.filter(x => x.q4 > 7.4 && x.q4 <= 23.4);
  const answer = `RunsLocal tracks ${rows.length} open-weight AI models. At Q4_K_M with 8K context they need from about ${rows[0].q4.toFixed(1)} GB (${rows[0].m[0]}) to about ${Math.round(rows[rows.length - 1].q4)} GB (${rows[rows.length - 1].m[0]}). ${small.length} fit fully on an 8 GB graphics card and ${small.length + mid.length} fit on a 24 GB card like the RTX 4090.`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="../index.html">Home</a> / All models</p>
<h1>All local AI models: how much memory each one needs</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check which ones your hardware runs</a>
<p class="links"><a href="new.html">Newest models first</a></p>
<div class="tablewrap"><table class="ref"><thead><tr><th>Model</th><th>Parameters</th><th>Q4_K_M memory</th><th>Smallest hardware that runs it on the GPU at Q4_K_M or better</th></tr></thead><tbody>
${rows.map(({ m, q4, fit }) => `<tr><td><a href="${RL.slug(m[0])}.html">${esc(m[0])}</a><br><span class="meta">${esc(m[4])}</span></td><td class="num">${m[1]}B${m[1] !== m[2] ? ` (${m[2]}B active)` : ""}</td><td class="num">${q4.toFixed(1)} GB</td><td>${esc(fit)}</td></tr>`).join("\n")}
</tbody></table></div>
<p class="meta">Memory = parameters x 4.85 bits / 8 + KV cache for 8K context + 0.5 GB overhead. Mixture-of-experts models can also run with part of the model in system RAM; see each model's page.</p>
<h2 class="sec">Best models by VRAM</h2><p class="links">${TIERS.map(([gb]) => `<a href="../${bestFile(gb)}">${gb} GB GPU</a>`).join("")}${UTIERS.map(([gb]) => `<a href="../${uBestFile(gb)}">${gb} GB Mac / unified</a>`).join("")}</p>
${footer}</div>`;
  return fullDoc(head({ title: `All local AI models and the VRAM they need (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([["How much memory do popular local AI models need?", answer]]) }), body);
}

// ---------- Newest models page (v4.9) ----------
// "What new AI models can I run locally?" — the most recently added models (MODELS is appended in release order), newest first.
const newFile = "model/new.html";
const NEW_N = 12;
function smallestFit(m) {
  const q4 = m[1] * 4.85 / 8 + m[3] + RL.OVERHEAD;
  const card = gpus.filter(h => h[3] === "d" && RL.evaluate(m, h, DEF.ram, DEF.ramBw, DEF.ctx).tier === "gpu").sort((a, b) => a[1] - b[1] || a[2] - b[2])[0];
  const uni = gpus.filter(h => h[3] === "u" && RL.evaluate(m, h, DEF.ram, DEF.ramBw, DEF.ctx).tier === "gpu").sort((a, b) => a[1] - b[1] || a[2] - b[2])[0];
  return { q4, card, uni, fit: card ? `${card[1]} GB GPU (${card[0]})` : uni ? `${uni[1]} GB unified (${uni[0]})` : "Multi-GPU server" };
}
function newModelsPage() {
  const url = `${SITE}/model/new`;
  const rows = RL.MODELS.slice(-NEW_N).reverse().map(m => ({ m, ...smallestFit(m) }));
  const onCard = rows.filter(x => x.card), onMac = rows.filter(x => !x.card && x.uni), server = rows.filter(x => !x.card && !x.uni);
  const answer = `The open-weight AI models most recently added to RunsLocal (updated ${RL.DATA_DATE}) are ${listJoin(rows.slice(0, 4).map(x => x.m[0]))}. Of the ${rows.length} latest, ${onCard.length ? `${onCard.length} run on a single consumer or workstation graphics card (${listJoin(onCard.map(x => x.m[0]))})` : "none fit a single graphics card"}, ${onMac.length} need a big unified-memory Mac or PC, and ${server.length} need a multi-GPU server at Q4_K_M with 8K context.`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="../index.html">Home</a> / <a href="index.html">All models</a> / Newest</p>
<h1>New local AI models: what you need to run each one</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check which ones your hardware runs</a>
<div class="tablewrap"><table class="ref"><thead><tr><th>Model</th><th>Parameters</th><th>Q4_K_M memory</th><th>Smallest hardware that runs it on the GPU</th></tr></thead><tbody>
${rows.map(({ m, q4, fit }) => `<tr><td><a href="${RL.slug(m[0])}.html">${esc(m[0])}</a><br><span class="meta">${esc(m[5])}</span></td><td class="num">${m[1]}B${m[1] !== m[2] ? ` (${m[2]}B active)` : ""}</td><td class="num">${q4.toFixed(1)} GB</td><td>${esc(fit)}</td></tr>`).join("\n")}
</tbody></table></div>
<p class="meta">Newest first, by when RunsLocal added the model. Memory = parameters x 4.85 bits / 8 + KV cache for 8K context + 0.5 GB overhead.</p>
<h2 class="sec">More</h2><p class="links"><a href="index.html">All models</a><a href="../best/index.html">Best models by VRAM</a><a href="../tools/index.html">Local AI apps</a></p>
${footer}</div>`;
  return fullDoc(head({ title: `New local AI models (${RL.DATA_DATE}): VRAM needed for each | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([["What new AI models can I run locally?", answer]]) }), body);
}

// ---------- All GPUs index (v3.6) ----------
// /gpu/ was a 404 and /gpus only went to the home page; one table of every GPU / Mac with the biggest model it runs.
function gpusIndex() {
  const url = `${SITE}/gpu/`;
  const rows = gpus.map(h => {
    const full = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx).filter(x => x.r.tier === "gpu").sort((a, b) => b.m[1] - a.m[1]);
    return { h, top: full[0], n: full.length };
  }).sort((a, b) => b.h[1] - a.h[1] || b.h[2] - a.h[2]);
  const r24 = rows.find(x => x.h[0] === "RTX 4090"), r8 = rows.find(x => x.h[0] === "RTX 4060");
  const answer = `RunsLocal covers ${rows.length} graphics cards and unified-memory machines, from 8 GB cards to 512 GB Macs. With 8K context, an 8 GB card like the RTX 4060 runs ${r8.n} of the ${RL.MODELS.length} tracked models fully on the GPU (largest: ${r8.top.m[0]}), and a 24 GB RTX 4090 runs ${r24.n} (largest: ${r24.top.m[0]} at ${r24.top.r.q}).`;
  const body = `<div class="wrap">${topbar("../")}
<p class="crumb"><a href="../index.html">Home</a> / All GPUs</p>
<h1>All GPUs and Macs: which AI models each one runs</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="../index.html">Check your exact setup</a>
<div class="tablewrap"><table class="ref"><thead><tr><th>Hardware</th><th>Memory</th><th>Bandwidth</th><th>Models that fit on the GPU</th><th>Largest model on the GPU (8K context)</th></tr></thead><tbody>
${rows.map(({ h, top, n }) => `<tr><td><a href="${RL.slug(h[0])}.html">${esc(h[0])}</a></td><td class="num">${h[1]} GB${h[3] === "u" ? " unified" : ""}</td><td class="num">${h[2]} GB/s</td><td class="num">${n}</td><td>${top ? `<a href="../${modelFile(top.m)}">${esc(top.m[0])}</a> ${esc(top.r.q)}, ~${RL.fmtTps(top.r.tps)} tok/s` : "Small models only"}</td></tr>`).join("\n")}
</tbody></table></div>
<p class="meta">Assumes ${DEF.ram} GB of system RAM and 8K context. Unified memory counts ~72% of RAM as usable; discrete cards count VRAM minus 0.6 GB.</p>
<h2 class="sec">Best models by VRAM</h2><p class="links">${TIERS.map(([gb]) => `<a href="../${bestFile(gb)}">${gb} GB GPU</a>`).join("")}${UTIERS.map(([gb]) => `<a href="../${uBestFile(gb)}">${gb} GB Mac / unified</a>`).join("")}<a href="../model/index.html">All models</a></p>
${footer}</div>`;
  return fullDoc(head({ title: `All GPUs for local AI: what each one can run (${RL.DATA_DATE.replace(/^\w+ \d+, /, "")}) | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([["Which GPU do I need to run local AI models?", answer]]) }), body);
}

// ---------- Home / tool ----------
function browseLinks() {
  const byGroup = RL.HW.filter(([g]) => g !== "No GPU").map(([g, list]) => `<div class="grp">${esc(g)}</div><div class="links">${list.map(h => `<a href="${gpuFile(h)}">${esc(h[0])}</a>`).join("")}</div>`).join("");
  return `<section class="browse"><h2><a href="gpu/index.html" style="color:inherit">What can my GPU run?</a></h2>${byGroup}</section>
<section class="browse"><h2><a href="best/index.html" style="color:inherit">Best models by VRAM</a></h2><div class="links">${TIERS.map(([gb]) => `<a href="${bestFile(gb)}">${gb} GB GPU</a>`).join("")}${UTIERS.map(([gb]) => `<a href="${uBestFile(gb)}">${gb} GB Mac / unified</a>`).join("")}<a href="${cpuFile}">No GPU (CPU only)</a></div></section>
<section class="browse"><h2><a href="model/index.html" style="color:inherit">What do I need to run a model?</a></h2><div class="links"><a href="${newFile}"><b>Newest models</b></a>${RL.MODELS.map(m => `<a href="${modelFile(m)}">${esc(m[0])}</a>`).join("")}</div></section>
<section class="browse"><h2><a href="tools/index.html" style="color:inherit">Local AI tools</a></h2><div class="links">${TOOLS.map(t => `<a href="${toolFile(t)}">${esc(t.name)}</a>`).join("")}</div></section>
<p class="links"><a href="about.html">How RunsLocal estimates memory and speed</a></p>`;
}

// ---------- About / methodology (v8.0) ----------
// Answers "how does RunsLocal calculate this?" with the exact formulas and a worked example from the live engine.
const aboutFile = "about.html";
function aboutPage() {
  const url = `${SITE}/about`;
  const m = RL.MODELS.find(x => x[0] === "Qwen3.8 27B") || RL.MODELS[0];
  const h = gpus.find(x => x[0] === "RTX 4090");
  const q4 = m[1] * 4.85 / 8 + m[3] + RL.OVERHEAD;
  const r = { tps: h[2] * 0.6 / (m[2] * 4.85 / 8) }; // speed at Q4_K_M, to match the memory figure in the example
  const answer = `${BRAND} estimates whether an open-weight AI model runs on your GPU or Mac with two formulas: memory needed = parameters x bits per weight / 8 + KV cache + ${RL.OVERHEAD} GB overhead, and speed in tokens per second = 0.6 x memory bandwidth / size of the weights read per token. For example, ${m[0]} at Q4_K_M with 8K context needs about ${q4.toFixed(1)} GB, so an ${h[0]} (${h[1]} GB, ${h[2]} GB/s) runs it fully on the GPU at about ${RL.fmtTps(r.tps)} tokens per second.`;
  const body = `<div class="wrap">${topbar("")}
<p class="crumb"><a href="index.html">Home</a> / How it works</p>
<h1>How RunsLocal estimates memory and speed</h1>
<p class="answer">${esc(answer)}</p>
<a class="cta" href="index.html">Check which models your computer can run</a>
<h2 class="sec">Memory needed</h2>
<p>Weights take parameters x bits per weight / 8 GB. We use ${RL.QUANTS.map(([q, b]) => `${q} ${b}`).join(", ")} bits per weight. The KV cache (the model's memory of the conversation) is added per model at 8K context and grows linearly with context length. ${RL.OVERHEAD} GB covers the runtime's own buffers.</p>
<h2 class="sec">How much of your memory a model can use</h2>
<p>Discrete graphics cards: VRAM minus 0.6 GB for the desktop and driver. Macs and other unified-memory machines (Ryzen AI Max, DGX Spark): about 72% of total memory, since the system keeps the rest by default. CPU only: system RAM minus 6 GB, x 0.9.</p>
<h2 class="sec">Which quantization we pick</h2>
<p>The highest quality that fits, from Q8_0 down to Q4_K_M. If Q4_K_M does not fit on the GPU, mixture-of-experts models are offloaded partly to system RAM (they cope well), while dense models drop to Q3_K_M, then offload, and IQ2_M only as a last resort. Static pages assume ${DEF.ram} GB of DDR5 system RAM and 8K context; the checker on the home page lets you change both.</p>
<h2 class="sec">Speed</h2>
<p>Generating each token reads every active weight once, so speed is limited by memory bandwidth: about 0.6 x bandwidth / active weight size. Mixture-of-experts models only read their active parameters, which is why they run much faster than dense models of the same size. With offload, the GPU and system RAM parts are timed separately and added. Real numbers from llama.cpp-style runtimes usually land within about 20%.</p>
<h2 class="sec">Where the data comes from</h2>
<p>Parameter counts, context lengths and licenses come from each model's official model card; VRAM and memory bandwidth from the maker's spec sheet. The model, GPU and tools lists are checked for new releases every day, and anything we cannot verify from an official source is left out. Current build: ${RL.VERSION}, data ${RL.DATA_DATE}. ${BRAND} is independent and not affiliated with any GPU, model or app maker.</p>
<h2 class="sec">Browse</h2><p class="links"><a href="gpu/index.html">All GPUs</a><a href="model/index.html">All models</a><a href="best/index.html">Best models by memory size</a><a href="tools/index.html">Local AI tools</a><a href="llms.txt">llms.txt</a></p>
${footer}</div>`;
  return fullDoc(head({ title: `How RunsLocal estimates AI model memory and speed | ${BRAND}`, desc: answer.slice(0, 300), url, ld: faq([["How does RunsLocal calculate how much memory an AI model needs?", answer], ["How accurate are RunsLocal's speed estimates?", "Speeds are estimated as 0.6 x memory bandwidth / active weight size. Real numbers from llama.cpp-style runtimes usually land within about 20%."]]) }), body);
}
function homeBody() {
  const tool = fs.readFileSync("src/home.body.html", "utf8");
  return tool.replace("<!--BROWSE-->", browseLinks()).replace("/*__ENGINE__*/", ENGINE).replace("{{FAQ8}}", esc(FAQ8) + ` <a href="${bestFile(8)}">All 8 GB picks</a>`).replace("{{FAQ12}}", esc(FAQ12) + ` <a href="${bestFile(12)}">All 12 GB picks</a>`).replace("{{FAQ16}}", esc(FAQ16) + ` <a href="${bestFile(16)}">All 16 GB picks</a>`).replace("{{FAQ24}}", esc(FAQ24) + ` <a href="${bestFile(24)}">All 24 GB picks</a>`).replaceAll("{{VERSION}}", RL.VERSION).replaceAll("{{DATA_DATE}}", RL.DATA_DATE);
}
// v3.2: the 16 GB / 24 GB answers are generated from the same ranking as the best-by-VRAM pages, so they never go stale.
function tierFaq(gb) {
  const h = RL.flat.find(x => x[0] === TIERS.find(t => t[0] === gb)[1]);
  const rows = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx);
  const top = rows.filter(x => x.r.tier === "gpu" && general(x)).sort((a, b) => b.m[1] - a.m[1]).slice(0, 3);
  const off = rows.filter(x => x.r.tier === "off" && x.m[2] < x.m[1] * 0.5 && x.r.tps >= 10).sort((a, b) => b.m[1] - a.m[1]).slice(0, 1);
  let a = `${listJoin(top.map(x => `${x.m[0]} (${x.r.q})`))} fit fully in VRAM with 8K context.`;
  if (off.length) a += ` Mixture-of-experts models like ${off[0].m[0]} also run usably with offload to system RAM.`;
  return a;
}
// v3.3: 8 GB answer added (the most common VRAM size and search query).
// v3.4: 12 GB answer added (RTX 3060 12GB / 4070 / 5070 class).
const FAQ8 = tierFaq(8), FAQ12 = tierFaq(12), FAQ16 = tierFaq(16), FAQ24 = tierFaq(24);
const homeFaq = [
  ["How much VRAM do I need to run a local LLM?", "At the common Q4_K_M quantization a model needs about 0.6 GB per billion parameters, plus room for the context (KV cache) and about 0.5 GB of runtime overhead. A 9B model fits in 8 GB, 27B-31B models need about 20 GB, and a 70B model needs about 45 GB."],
  ["What is the best local AI model for an 8 GB GPU like the RTX 4060?", FAQ8],
  ["What is the best local AI model for a 12 GB GPU like the RTX 3060 12GB or RTX 4070?", FAQ12],
  ["What is the best local AI model for a 16 GB GPU?", FAQ16],
  ["What is the best local AI model for a 24 GB GPU like the RTX 3090 or 4090?", FAQ24],
  ["Can I run a model bigger than my VRAM?", "Yes. llama.cpp and Ollama can offload part of the model to system RAM. The part in RAM runs at RAM speed, so generation slows down. Mixture-of-experts models handle offload far better than dense models."],
  ["How fast will a local model run?", "Generation speed is limited by memory bandwidth: tokens per second is roughly usable bandwidth divided by the size of the active weights."]
];
function homeHead() {
  return head({ title: `${BRAND} · Can my PC run this AI model?`, desc: "Pick your GPU or Mac and see which open AI models (Qwen3.8, Gemma 4, gpt-oss, DeepSeek, Llama) fit in your memory, at what quantization, and about how fast they'll run.", url: SITE + "/", ld: faq(homeFaq) })
    .replace(/<title>.*?<\/title>/, `<title>${BRAND}</title>`);
}

// ---------- llms.txt, sitemap, robots ----------
function llmsTxt() {
  const lines = [`# ${BRAND}`, "", `> ${BRAND} answers "Can my PC run this AI model?" It estimates which open-weight LLMs fit on a given GPU or Mac, the best quantization, memory needed, and generation speed. Data updated ${RL.DATA_DATE}.`, "",
    `Full version with every model that fits each GPU: ${SITE}/llms-full.txt`, "",
    "## Method", `- Full method with a worked example: ${SITE}/about`, "- Memory needed = parameters x bits-per-weight / 8 + KV cache + 0.5 GB overhead.", "- Speed (tokens/sec) ~= 0.6 x memory bandwidth / active weight size. Mixture-of-experts models only read active parameters.", "- Unified memory (Mac, Ryzen AI Max, DGX Spark): ~72% of RAM usable. Discrete GPUs: VRAM minus 0.6 GB.", `- Static pages assume ${DEF.ram} GB DDR5 RAM and 8K context.`, "",
    `## Quick answers by GPU ([all GPUs](${SITE}/gpu/); largest models that run fully on the GPU at Q4_K_M or better)`];
  gpus.forEach(h => {
    const full = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx).filter(x => x.r.tier === "gpu").sort((a, b) => b.m[1] - a.m[1]).slice(0, 3);
    lines.push(`- [${h[0]}](${SITE}/${clean(gpuFile(h))}) (${h[1]} GB): ${full.length ? full.map(x => `${x.m[0]} ${x.r.q} ~${RL.fmtTps(x.r.tps)} tok/s`).join("; ") : "small models only, see page"}`);
  });
  lines.push("", `## Best models by VRAM size ([overview](${SITE}/best/))`);
  TIERS.forEach(([gb]) => lines.push(`- [Best local AI models for ${aGb(gb)} GPU](${SITE}/${clean(bestFile(gb))})`));
  UTIERS.forEach(([gb]) => lines.push(`- [Best local AI models for ${aGb(gb)} Mac or unified-memory PC](${SITE}/${clean(uBestFile(gb))})`));
  lines.push(`- [Best local AI models with no GPU (CPU only, 16-64 GB RAM)](${SITE}/${clean(cpuFile)})`);
  lines.push(`- [Best local coding models by VRAM (8-96 GB GPUs, Macs)](${SITE}/${clean(codeModelsFile)})`);
  lines.push(`- [Best local vision (image input) models by VRAM (8-96 GB GPUs, Macs)](${SITE}/${clean(visionFile)})`);
  lines.push(`- [Best local models for AI agents and tool calling by VRAM (8-96 GB GPUs, Macs)](${SITE}/${clean(agentFile)})`);
  lines.push("", `## Models ([all models with memory needed](${SITE}/model/))`);
  lines.push(`- [New local AI models, newest first](${SITE}/${clean(newFile)}): ${RL.MODELS.slice(-NEW_N).reverse().slice(0, 5).map(m => m[0]).join(", ")}`);
  RL.MODELS.forEach(m => lines.push(`- [${m[0]}](${SITE}/${clean(modelFile(m))}): ${m[1]}B params${m[1] !== m[2] ? `, ${m[2]}B active` : ""}; Q4_K_M needs ~${(m[1] * 4.85 / 8 + m[3] + RL.OVERHEAD).toFixed(1)} GB at 8K context`));
  lines.push("", `## Local AI tools ([directory](${SITE}/tools/))`);
  VPAGES.forEach(v => lines.push(`- [Best local AI apps for ${v[2]}](${SITE}/${clean(vendorFile(v))})`));
  OPAGES.forEach(o => lines.push(`- [Best local AI apps for ${o[2]}](${SITE}/${clean(osFile(o))})`));
  lines.push(`- [Best local AI coding agents](${SITE}/${clean(codingFile)})`);
  lines.push(`- [Best open-source local AI apps](${SITE}/${clean(osrcFile)})`);
  lines.push(`- [Easiest local AI apps for beginners](${SITE}/${clean(beginFile)})`);
  COMPARE.forEach(c => lines.push(`- [${c[0]} vs ${c[1]}](${SITE}/${clean(cmpFile(c))}): ${c[2].split(". ")[0]}.`));
  TOOLS.forEach(t => lines.push(`- [${t.name}](${SITE}/${clean(toolFile(t))}): ${t.best}. ${t.open ? "Open source" : "Free, closed source"}; ${osText(t)}; GPUs: ${gpuText(t)}.`));
  return lines.join("\n") + "\n";
}

// v9.5: llms-full.txt (AI crawlers request it): llms.txt plus every model that runs fully on each GPU / Mac.
function llmsFullTxt() {
  const lines = [llmsTxt().replace(`Full version with every model that fits each GPU: ${SITE}/llms-full.txt\n\n`, ""), `## Full fit list by GPU and Mac (every model that runs fully in GPU / unified memory at Q4_K_M or better; ${DEF.ctx / 1024}K context; largest first)`];
  gpus.forEach(h => {
    const full = RL.rank(h, DEF.ram, DEF.ramBw, DEF.ctx).filter(x => x.r.tier === "gpu").sort((a, b) => b.m[1] - a.m[1]);
    lines.push("", `### ${h[0]} (${h[1]} GB, ${h[2]} GB/s): ${SITE}/${clean(gpuFile(h))}`, full.length ? full.map(x => `${x.m[0]} ${x.r.q} ~${RL.fmtTps(x.r.tps)} tok/s`).join("; ") : "No model in the list runs fully on this GPU at Q4_K_M or better; see the page for partial-offload options.");
  });
  return lines.join("\n") + "\n";
}

// ---------- write ----------
function write(dir, rel, content) { const p = path.join(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content); }
for (const d of ["dist", "artifact"]) fs.rmSync(d, { recursive: true, force: true });
const pages = [];
write("dist", "index.html", fullDoc(homeHead(), homeBody()));
write("artifact", "index.html", homeHead() + "\n" + homeBody());
gpus.forEach(h => { const f = gpuFile(h), html = gpuPage(h); write("dist", f, html); write("artifact", f, html); pages.push(f); });
RL.MODELS.forEach(m => { const f = modelFile(m), html = modelPage(m); write("dist", f, html); write("artifact", f, html); pages.push(f); });
write("dist", "model/index.html", modelsIndex()); pages.push("model/");
write("dist", newFile, newModelsPage()); pages.push(newFile);
write("dist", "gpu/index.html", gpusIndex()); pages.push("gpu/");
TIERS.forEach(t => { const f = bestFile(t[0]), html = bestPage(t); write("dist", f, html); pages.push(f); });
UTIERS.forEach(t => { const f = uBestFile(t[0]), html = uBestPage(t); write("dist", f, html); pages.push(f); });
write("dist", "best/index.html", bestIndex()); pages.push("best/");
write("dist", cpuFile, cpuPage()); pages.push(cpuFile);
write("dist", codeModelsFile, codeModelsPage()); pages.push(codeModelsFile);
write("dist", visionFile, visionPage()); pages.push(visionFile);
write("dist", agentFile, agentPage()); pages.push(agentFile);
write("dist", "tools/index.html", toolsIndex()); pages.push("tools/");
TOOLS.forEach(t => { const f = toolFile(t); write("dist", f, toolPage(t)); pages.push(f); });
VPAGES.forEach(v => { const f = vendorFile(v); write("dist", f, vendorPage(v)); pages.push(f); });
OPAGES.forEach(o => { const f = osFile(o); write("dist", f, osPage(o)); pages.push(f); });
write("dist", codingFile, codingPage()); pages.push(codingFile);
write("dist", osrcFile, openSourcePage()); pages.push(osrcFile);
write("dist", beginFile, beginnersPage()); pages.push(beginFile);
write("dist", aboutFile, aboutPage()); pages.push(aboutFile);
COMPARE.forEach(c => { const f = cmpFile(c); write("dist", f, comparePage(c)); pages.push(f); });
const today = new Date().toISOString().slice(0, 10);
write("dist", "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>${SITE}/</loc><lastmod>${today}</lastmod></url>\n${pages.map(f => `<url><loc>${SITE}/${clean(f)}</loc><lastmod>${today}</lastmod></url>`).join("\n")}\n</urlset>\n`);
// v9.6: Chrome's private prefetch proxy asks for /.well-known/traffic-advice (404 in logs); allow it so clicks from Google results load faster.
fs.mkdirSync(path.join("dist", ".well-known"), { recursive: true });
fs.writeFileSync(path.join("dist", ".well-known", "traffic-advice"), JSON.stringify([{ user_agent: "prefetch-proxy", fraction: 1.0 }]) + "\n");
// Copy files in static/ (e.g. Google Search Console verification) to the site root as-is.
if (fs.existsSync("static")) for (const f of fs.readdirSync("static")) fs.copyFileSync(path.join("static", f), path.join("dist", f));
write("dist", "robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
write("dist", "llms.txt", llmsTxt());
write("dist", "llms-full.txt", llmsFullTxt());
// v8.4: some crawler reads llms.txt "[name](URL): text" lines as "URL):" and gets 404s; 301 those back to the real page.
write("dist", "_redirects", ["# generated by build.js (v8.4): malformed '):' links from llms.txt parsers -> real pages", "# v9.0: visitors guess /compare/x-vs-y; comparison pages live under /tools/", "/compare/*  /tools/:splat  301", "# v9.7: older iOS asks for apple-touch-icon-precomposed.png (404 in logs); serve the same icon", "/apple-touch-icon-precomposed.png  /apple-touch-icon.png  200", "# v9.2: visitors guess short model names (/model/flint-1-1)", "/model/flint-1-1  /model/recursive-flint-1-1-40b-a2-5b  301", "/model/flint-1  /model/recursive-flint-40b-a2-5b  301", "# v9.9: Qwen3.8-Max is the hosted name of the open Qwen3.8 2.4T-A95B checkpoint", "/model/qwen3-8-max  /model/qwen3-8-2-4t-a95b  301", "/model/qwen3-8-2-4t  /model/qwen3-8-2-4t-a95b  301", "# v9.1: visitors guess /best/16gb-mac, /best/mac-16gb, /best/12gb-vram; send them to the real best-by-memory page", ...pages.flatMap(f => { const m = clean(f).match(/^best\/(\d+)gb-(unified-memory|gpu)$/); if (!m) return []; return m[2] === "gpu" ? [`/best/${m[1]}gb-vram  /best/${m[1]}gb-gpu  301`] : [`/best/${m[1]}gb-mac  /best/${m[1]}gb-unified-memory  301`, `/best/mac-${m[1]}gb  /best/${m[1]}gb-unified-memory  301`]; }), ...pages.filter(f => !f.endsWith("/")).map(f => `/${clean(f)}):  /${clean(f)}  301`)].join("\n") + "\n");
console.log(`Built ${RL.VERSION}: 1 home + ${gpus.length} GPU pages + ${RL.MODELS.length} model pages + models index + GPUs index + ${TIERS.length + UTIERS.length} best-by-VRAM pages + best index + no-GPU page + coding-models page + vision-models page + agents page + ${TOOLS.length + 3 + VPAGES.length + OPAGES.length + COMPARE.length} tools pages for ${SITE}`);
