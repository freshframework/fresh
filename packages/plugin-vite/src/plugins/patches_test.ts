import { expect } from "@std/expect/expect";
import { join } from "@std/path";
import { build, createServer } from "vite";
import { patches } from "./patches.ts";

Deno.test("a CommonJS require uses the resolved module's exports", async () => {
  const root = await Deno.makeTempDir({ prefix: "fresh-cjs-reexport-" });
  try {
    const files = {
      "entry.mjs":
        `import { read } from "./consumer.cjs"; export const result = read();`,
      "direct.cjs": `const single = require("./sibling.cjs");
        exports.result = single.other;`,
      "consumer.cjs": `
        const dual = require("./dual.mjs");
        const sibling = require("./sibling.cjs");
        const cycle = require("./cycle-a.cjs");
        const publicMarker = require("./public-marker.mjs");
        const path = require("node:path");
        exports.read = () => [
          dual.hello(), dual.other, sibling.other,
          path.basename("/a/b"), cycle.both(), publicMarker.value,
        ];
      `,
      "dual.mjs": `
        export const hello = () => "hello";
        export * from "./sibling.cjs";
      `,
      "sibling.cjs": `exports.other = 1; exports.default = { other: 99 };`,
      "cycle-a.cjs": `
        const b = require("./cycle-b.cjs");
        exports.label = "a";
        exports.both = () => b.both();
      `,
      "cycle-b.cjs": `
        const a = require("./cycle-a.cjs");
        exports.both = () => a.label + "b";
      `,
      "public-marker.mjs": `
        export const __require = {
          value: 42,
          get id() { throw new Error("unexpected property read"); },
        };
      `,
    };
    for (const [name, text] of Object.entries(files)) {
      await Deno.writeTextFile(join(root, name), text);
    }

    const buildResult = await build({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [patches()],
      build: { ssr: "entry.mjs", write: false },
    });
    if (!("output" in buildResult)) {
      throw new Error("Expected a single build output");
    }
    const entry = buildResult.output.find((file) =>
      file.type === "chunk" && file.isEntry
    );
    if (entry?.type !== "chunk") throw new Error("Missing server entry");
    const bundled = await import(
      `data:text/javascript,${encodeURIComponent(entry.code)}`
    );
    const expected = ["hello", 1, 1, "b", "ab", 42];
    expect(bundled.result).toEqual(expected);

    const server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [patches()],
      optimizeDeps: { noDiscovery: true },
      server: { middlewareMode: true, hmr: false, watch: null },
    });
    try {
      expect((await server.ssrLoadModule("/direct.cjs")).result).toBe(1);
      expect((await server.ssrLoadModule("/entry.mjs")).result).toEqual(
        expected,
      );
    } finally {
      await server.close();
    }
  } finally {
    await Deno.remove(root, { recursive: true });
  }
});
