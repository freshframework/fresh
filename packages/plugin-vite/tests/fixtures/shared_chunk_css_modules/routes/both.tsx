// @ts-ignore upstream issue https://github.com/denoland/deno/issues/30560
import base from "../components/SharedCssModule.module.css";
// @ts-ignore upstream issue https://github.com/denoland/deno/issues/30560
import override from "../components/Override.module.css";

export default function Page() {
  return <h1 class={`${base.root} ${override.root}`}>blue text</h1>;
}
