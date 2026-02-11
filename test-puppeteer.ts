import puppeteer from "puppeteer-core";
import { readFileSync, readdirSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CHROME_PATH =
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

type Answers = Record<string, string | string[]>;
const answers: Answers = JSON.parse(
    readFileSync(join(__dirname, "answers.json"), "utf-8")
);

function norm(s: string): string {
    return s.replace(/\s+/g, " ").trim();
}

function findAnswer(qtext: string): string[] | null {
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

async function main() {
    const browser = await puppeteer.launch({
        headless: true,
        executablePath: CHROME_PATH,
        args: ["--no-first-run"],
    });
    const page = await browser.newPage();

    const files = readdirSync(join(__dirname, "out")).filter((f) =>
        f.endsWith(".html")
    );

    let totalQ = 0,
        okQ = 0,
        mismatchQ = 0,
        notFoundQ = 0;
    const problems: string[] = [];

    for (const file of files) {
        const filePath = join(__dirname, "out", file);
        await page.goto(`file://${filePath}`, { waitUntil: "load" });

        const questionEls = await page.$$(".que");

        for (const qEl of questionEls) {
            totalQ++;

            // Step 1: extract qtext (same as solve.ts)
            const qtext = await qEl.$eval(
                ".qtext",
                (el) => el.textContent?.trim() ?? ""
            );

            // Step 2: find answer in JSON (same as solve.ts)
            const correct = findAnswer(qtext);
            if (!correct) {
                notFoundQ++;
                problems.push(`[${file}] NOT FOUND: "${qtext.slice(0, 70)}"`);
                continue;
            }

            // Step 3: get rows (same selector as solve.ts)
            const rows = await qEl.$$(".answer > div[class^='r']");
            if (rows.length === 0) {
                problems.push(
                    `[${file}] NO ROWS: "${qtext.slice(0, 70)}" (selector ".answer > div[class^='r']" matched 0)`
                );
                mismatchQ++;
                continue;
            }

            // Step 4: collect option texts (same as solve.ts)
            const options: { text: string; idx: number }[] = [];
            for (let i = 0; i < rows.length; i++) {
                const text = await rows[i]
                    .$eval(
                        ".flex-fill",
                        (el) => el.textContent?.trim() ?? ""
                    )
                    .catch(() => "");
                options.push({ text, idx: i });
            }

            // Step 5: match answers (same logic as solve.ts)
            let clicked = 0;
            for (const a of correct) {
                const na = norm(a);
                let best = options.find((o) => norm(o.text) === na);
                if (!best) {
                    const matches = options.filter((o) =>
                        norm(o.text).includes(na)
                    );
                    if (matches.length > 0) {
                        best = matches.reduce((a, b) =>
                            a.text.length < b.text.length ? a : b
                        );
                    }
                }

                if (best) {
                    // Step 6: verify input exists in row (same selector)
                    const input = await rows[best.idx].$(
                        "input[type='radio'], input[type='checkbox']"
                    );
                    if (input) {
                        clicked++;
                    } else {
                        problems.push(
                            `[${file}] NO INPUT in row for: "${qtext.slice(0, 50)}" -> "${best.text.slice(0, 40)}"`
                        );
                    }
                } else {
                    problems.push(
                        `[${file}] ANSWER NOT IN OPTIONS: "${qtext.slice(0, 50)}" answer="${na.slice(0, 40)}" opts=[${options.map((o) => o.text.slice(0, 30)).join("; ")}]`
                    );
                }
            }

            if (clicked === correct.length) {
                okQ++;
            } else {
                mismatchQ++;
            }
        }
    }

    await browser.close();

    console.log(
        `Total: ${totalQ} | OK: ${okQ} | Mismatch: ${mismatchQ} | Not found: ${notFoundQ}`
    );
    if (problems.length > 0) {
        console.log(`\n${problems.length} problems:`);
        problems.forEach((p) => console.log(`  ${p}`));
    } else {
        console.log("\nAll good — no problems found.");
    }
}

main().catch(console.error);
