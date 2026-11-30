/** True only when serving the dedicated local Toy development entry. */
declare const __TOY_DEVELOPMENT__: boolean;

interface ToyBoot {
  reached(step: 2 | 3 | 4 | 5 | 6): void;
  fail(step: 2 | 3 | 4 | 5 | 6, detail: string): void;
  fatal(detail: string): void;
  dismiss(): void;
}

interface Window {
  sofarawayBoot?: ToyBoot;
}
