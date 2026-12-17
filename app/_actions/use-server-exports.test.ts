import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Arquivo "use server" só pode exportar funções async: com um objeto exportado (CANCEL_ERRORS, Prompt 22)
// o build passa e o Vitest também, mas o Next recusa a action em produção (500). Esta varredura pega antes.
const APP_DIR = path.resolve(__dirname, "..");

const useServerFiles = (readdirSync(APP_DIR, { recursive: true }) as string[])
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => path.join(APP_DIR, file))
  .filter((file) => /^\s*["']use server["']/.test(readFileSync(file, "utf-8")));

// Exports que somem no build (tipos) ou são funções async.
const ALLOWED = [
  /^export\s+(type|interface)\s/,
  /^export\s+(default\s+)?async\s+function\b/,
  /^export\s+const\s+\w+\s*(:[^=]+)?=\s*async\b/,
];

describe('arquivos "use server"', () => {
  it("existem (a varredura encontra as actions)", () => {
    expect(useServerFiles.length).toBeGreaterThan(0);
  });

  it.each(useServerFiles.map((file) => [path.relative(APP_DIR, file), file]))("%s só exporta funções async", (_, file) => {
    const invalid = readFileSync(file, "utf-8")
      .split(/\r?\n/)
      .filter((line) => line.startsWith("export") && !ALLOWED.some((re) => re.test(line)));
    expect(invalid).toEqual([]);
  });
});
