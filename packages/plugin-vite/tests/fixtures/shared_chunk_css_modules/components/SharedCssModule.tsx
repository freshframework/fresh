// @ts-ignore upstream issue https://github.com/denoland/deno/issues/30560
import styles from "./SharedCssModule.module.css";

export function SharedCssModule() {
  return (
    <div class="purple">
      <h1 class={styles.root}>purple text</h1>
    </div>
  );
}
