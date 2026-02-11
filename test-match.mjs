import { readFileSync, readdirSync } from "fs";

const answers = JSON.parse(readFileSync("answers.json", "utf-8"));
const norm = (s) => s.replace(/\s+/g, " ").trim();

function findAnswer(qtext) {
    const q = norm(qtext);
    for (const [key, val] of Object.entries(answers)) {
        if (norm(key) === q) return Array.isArray(val) ? val : [val];
    }
    for (const [key, val] of Object.entries(answers)) {
        const k = norm(key);
        if (q.includes(k) || k.includes(q)) return Array.isArray(val) ? val : [val];
    }
    return null;
}

// Decode HTML entities like Puppeteer's textContent would
function decodeHtml(s) {
    return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

const files = readdirSync("out").filter((f) => f.endsWith(".html"));
let totalQ = 0, okQ = 0, mismatchQ = 0, notFoundQ = 0;
const problems = [];

for (const file of files) {
    const html = readFileSync("out/" + file, "utf-8");
    const queMatches = [...html.matchAll(/(<div id="question-[^"]*" class="que.*?)(?=<div id="question-|<div class="submitbtns">)/gs)];

    for (const queMatch of queMatches) {
        totalQ++;
        const queHtml = queMatch[1];
        const qtextMatch = queHtml.match(/<div class="qtext">(.*?)<\/div>/s);
        if (!qtextMatch) continue;

        const qtext = qtextMatch[1].trim();
        const correct = findAnswer(qtext);

        if (!correct) {
            notFoundQ++;
            problems.push({ file, q: qtext.slice(0, 60), issue: "NOT FOUND" });
            continue;
        }

        // Extract page options (decode HTML entities like textContent would)
        const rowMatches = [...queHtml.matchAll(/<div class="r[01]">.*?<div class="flex-fill ms-1">(.*?)<\/div>/gs)];
        const pageOptions = rowMatches.map((m) => decodeHtml(norm(m[1])));

        // Same matching logic as solve.ts: exact first, then includes (shortest)
        let clicked = 0;
        const clickedOptions = [];
        for (const a of correct) {
            const na = norm(a);
            let bestIdx = pageOptions.findIndex((po) => po === na);
            if (bestIdx === -1) {
                // Fallback: option contains answer, pick shortest
                let bestLen = Infinity;
                pageOptions.forEach((po, i) => {
                    if (po.includes(na) && po.length < bestLen) {
                        bestIdx = i;
                        bestLen = po.length;
                    }
                });
            }
            if (bestIdx !== -1) {
                clicked++;
                clickedOptions.push(pageOptions[bestIdx]);
            }
        }

        if (clicked === correct.length) {
            okQ++;
        } else {
            mismatchQ++;
            const missed = correct.filter((a) => {
                const na = norm(a);
                return !pageOptions.some((po) => po === na || po.includes(na));
            });
            problems.push({
                file,
                q: qtext.slice(0, 60),
                issue: `MISMATCH (${clicked}/${correct.length}): missed "${missed.join(", ").slice(0, 80)}" | page opts: [${pageOptions.map((p) => p.slice(0, 35)).join("; ")}]`,
            });
        }
    }
}

console.log("Total:", totalQ, "| OK:", okQ, "| Mismatch:", mismatchQ, "| Not found:", notFoundQ);
if (problems.length > 0) {
    console.log(`\n${problems.length} problems:`);
    problems.forEach((p) => console.log(`  [${p.file}] ${p.q || ""} -> ${p.issue}`));
} else {
    console.log("\nAll good — no problems found.");
}
