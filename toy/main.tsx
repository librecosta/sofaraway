import { createRoot } from 'react-dom/client';

const boot = window.sofarawayBoot;
const element = document.getElementById('root')!;
boot?.reached(2);

if (__TOY_DEVELOPMENT__) {
  const root = createRoot(element);
  if (window === window.top) {
    document.documentElement.lang = 'en';
    void import('./dev/DevConsole').then(({ DevConsole }) => {
      root.render(<DevConsole />);
      boot?.dismiss();
    });
  } else {
    void import('./dev/DevPlayer').then(({ DevPlayer }) => {
      root.render(<DevPlayer />);
      boot?.dismiss();
    });
  }
} else {
  // The viewport later imports the same cached Runtime module when attaching its canvas.
  void Promise.all([import('./NativePlayer'), import('../app/game/runtime/GameRuntime.client')]).then(
    ([{ NativePlayer }]) => {
      boot?.reached(3);
      const fail = (error: unknown) => {
        boot?.fail(4, 'React initialization failed');
        console.error(error);
      };
      try {
        createRoot(element, { onUncaughtError: fail }).render(<NativePlayer boot={boot} />);
      } catch (error) { fail(error); }
    },
    error => {
      boot?.fail(3, 'Game module load failed');
      console.error(error);
    },
  );
}
