// @ts-ignore upstream issue https://github.com/denoland/deno/issues/30560
import styles from "../components/Override.module.css";

export default function Page() {
  return <h1 class={styles.root}>blue text</h1>;
}
