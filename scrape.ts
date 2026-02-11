import puppeteer from "puppeteer-core";
import { writeFile, mkdir } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const MOODLE_SESSION = "??????????????????????????";

const __dirname = dirname(fileURLToPath(import.meta.url));

const pages = [
    "https://lms.bsuir.by/mod/quiz/attempt.php?attempt=62????&cmid=34????",
    "https://lms.bsuir.by/mod/quiz/attempt.php?attempt=62????&cmid=34????",
    "https://lms.bsuir.by/mod/quiz/attempt.php?attempt=62????&cmid=34????",
    "https://lms.bsuir.by/mod/quiz/attempt.php?attempt=62????&cmid=34????",
    "https://lms.bsuir.by/mod/quiz/attempt.php?attempt=62????&cmid=34????",
    "https://lms.bsuir.by/mod/quiz/attempt.php?attempt=62????&cmid=34????",
];

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

async function main() {
    const outDir = join(__dirname, "out");
    await mkdir(outDir, { recursive: true });

    const browser = await puppeteer.launch({
        headless: true,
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

    for (const url of pages) {
        const cmid = new URL(url).searchParams.get("cmid")!;
        console.log(`Fetching cmid=${cmid}...`);

        await page.goto(url, { waitUntil: "networkidle2" });

        const html = await page.evaluate(() => document.body.outerHTML);
        const filePath = join(outDir, `${cmid}.html`);
        await writeFile(filePath, html, "utf-8");

        console.log(`  Saved ${filePath}`);
    }

    await browser.close();
    console.log("Done.");
}

main();
