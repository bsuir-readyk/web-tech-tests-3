import puppeteer from "puppeteer-core";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const MOODLE_SESSION = "??????????????????????????";
const __dirname = dirname(fileURLToPath(import.meta.url));
const CHROME_PATH =
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const pages = [
    "https://lms.bsuir.by/mod/quiz/attempt.php?attempt=62????&cmid=34????",
];

type Answers = Record<string, string | string[]>;

const answers: Answers = JSON.parse(
    readFileSync(join(__dirname, "answers.json"), "utf-8")
);

function norm(s: string): string {
    return s.replace(/\s+/g, " ").trim();
}

function findAnswer(qtext: string): string[] | null {
    const q = norm(qtext);
    // Exact match first
    for (const [key, val] of Object.entries(answers)) {
        if (norm(key) === q) {
            return Array.isArray(val) ? val : [val];
        }
    }
    // Substring match
    for (const [key, val] of Object.entries(answers)) {
        const k = norm(key);
        if (q.includes(k) || k.includes(q)) {
            return Array.isArray(val) ? val : [val];
        }
    }
    return null;
}

function sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms));
}

async function solvePage(
    page: puppeteer.Page,
    url: string
): Promise<{ answered: number; skipped: number; notFound: number }> {
    const cmid = new URL(url).searchParams.get("cmid")!;
    console.log(`\n=== Page cmid=${cmid} ===`);
    await page.goto(url, { waitUntil: "networkidle2" });

    const questionEls = await page.$$(".que");
    console.log(`Found ${questionEls.length} questions`);

    let answered = 0,
        skipped = 0,
        notFound = 0;

    for (const qEl of questionEls) {
        const qtext = await qEl.$eval(
            ".qtext",
            (el) => el.textContent?.trim() ?? ""
        );
        const correct = findAnswer(qtext);

        if (!correct) {
            console.log(`  [NOT FOUND] "${qtext.slice(0, 80)}"`);
            notFound++;
            continue;
        }

        // Each answer row is .r0 or .r1 inside .answer
        const rows = await qEl.$$(".answer > div[class^='r']");

        // Collect all option texts with their row handles
        const options: { text: string; row: typeof rows[0] }[] = [];
        for (const row of rows) {
            const text = await row
                .$eval(".flex-fill", (el) => el.textContent?.trim() ?? "")
                .catch(() => "");
            options.push({ text, row });
        }

        let clicked = 0;
        for (const a of correct) {
            const na = norm(a);
            // 1) Exact match
            let best = options.find((o) => norm(o.text) === na);
            // 2) Fallback: option contains answer — pick shortest match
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
                const input = await best.row.$(
                    "input[type='radio'], input[type='checkbox']"
                );
                if (input) {
                    await input.evaluate((el: HTMLInputElement) => {
                        if (!el.checked) {
                            el.checked = true;
                            el.dispatchEvent(new Event("change", { bubbles: true }));
                            el.dispatchEvent(new Event("click", { bubbles: true }));
                        }
                    });
                    clicked++;
                    await sleep(100);
                }
            }
        }

        if (clicked > 0) {
            console.log(
                `  [OK] ${qtext.slice(0, 50)}... -> ${clicked} option(s)`
            );
            answered++;
        } else {
            console.log(
                `  [MISMATCH] ${qtext.slice(0, 50)}... (answer not found in page options)`
            );
            skipped++;
        }
    }

    return { answered, skipped, notFound };
}

async function main() {
    const browser = await puppeteer.launch({
        headless: false,
        executablePath: CHROME_PATH,
        args: ["--no-first-run"],
    });

    const page = await browser.newPage();
    await page.setCookie({
        name: "MoodleSession",
        value: MOODLE_SESSION,
        domain: "lms.bsuir.by",
        path: "/",
        httpOnly: true,
        secure: true,
    });

    let totalAnswered = 0,
        totalSkipped = 0,
        totalNotFound = 0;

    for (const url of pages) {
        const { answered, skipped, notFound } = await solvePage(page, url);
        totalAnswered += answered;
        totalSkipped += skipped;
        totalNotFound += notFound;
        await sleep(500);
    }

    console.log(`\n=== Summary ===`);
    console.log(`Answered: ${totalAnswered}`);
    console.log(`Skipped (answer mismatch): ${totalSkipped}`);
    console.log(`Not found in JSON: ${totalNotFound}`);
    console.log(`\nBrowser left open — review answers before submitting.`);
}

main().catch(console.error);
