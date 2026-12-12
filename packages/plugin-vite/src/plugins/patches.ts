import { normalizePath, type Plugin } from "vite";
import { isAbsolute, relative } from "@std/path";
import { realpathSync } from "node:fs";
import * as babel from "@babel/core";
import { cjsPlugin, REQUIRE_KEY, REQUIRE_RUNTIME } from "./patches/commonjs.ts";
import { jsxComments } from "./patches/jsx_comment.ts";
import { inlineEnvVarsPlugin } from "./patches/inline_env_vars.ts";
import { removePolyfills } from "./patches/remove_polyfills.ts";
import { JS_REG, JSX_REG } from "../utils.ts";
import { codeEvalPlugin } from "./patches/code_eval.ts";

// @ts-ignore Workaround for https://github.com/denoland/deno/issues/30850
const { default: babelReact } = await import("@babel/preset-react");

const RESOLVED_REQUIRE_KEY = "\0" + REQUIRE_KEY;

function moduleId(root: string, id: string): string {
  return isAbsolute(id) ? `file:${normalizePath(relative(root, id))}` : id;
}

export function patches(): Plugin {
  let isDev = false;
  let root: string;

  return {
    name: "fresh:patches",
    sharedDuringBuild: true,
    config(_, env) {
      isDev = env.command === "serve";
    },
    configResolved(config) {
      try {
        root = realpathSync(config.root);
      } catch {
        root = config.root;
      }
    },
    applyToEnvironment() {
      return true;
    },
    async resolveId(source, importer) {
      if (source === REQUIRE_RUNTIME) return "\0" + REQUIRE_RUNTIME;
      if (!source.startsWith(REQUIRE_KEY)) return;
      const specifier = source.slice(REQUIRE_KEY.length);
      const target = await this.resolve(specifier, importer, {
        skipSelf: true,
      });
      // Resolve only the key. Keep the actual import of the dependency in
      // its original position so resolving keys cannot block a module cycle.
      return RESOLVED_REQUIRE_KEY +
        (target ? moduleId(root, target.id) : specifier);
    },
    load(id) {
      if (id === "\0" + REQUIRE_RUNTIME) {
        return `
const entries = new WeakMap();
export function tagRequire(key, value) {
  const tag = {};
  entries.set(tag, { key, value });
  return tag;
}
export function readRequire(tag, key) {
  const entry = entries.get(tag);
  if (entry === undefined) return tag;
  if (entry.key === key) return entry.value;
}
`;
      }
      if (!id.startsWith(RESOLVED_REQUIRE_KEY)) return;
      return `export default ${
        JSON.stringify(id.slice(RESOLVED_REQUIRE_KEY.length))
      };`;
    },
    transform: {
      filter: {
        id: JS_REG,
      },
      handler(code, id) {
        const presets = [];
        if (this.environment.config.consumer === "client" && JSX_REG.test(id)) {
          presets.push([babelReact, {
            runtime: "automatic",
            importSource: "preact",
            development: isDev,
            throwIfNamespace: false,
          }]);
        }

        const env = isDev ? "development" : "production";

        const plugins: babel.PluginItem[] = [
          codeEvalPlugin(this.environment.config.consumer, env),
          [cjsPlugin, { moduleId: moduleId(root, id) }],
          removePolyfills,
          jsxComments,
          inlineEnvVarsPlugin(env, Deno.env.toObject()),
        ];

        const res = babel.transformSync(code, {
          filename: id,
          babelrc: false,
          compact: false,
          plugins,
          presets,
          sourceMaps: "both",
        });

        if (res?.code) {
          return {
            code: res.code,
            map: res.map,
          };
        }
      },
    },
  };
}
