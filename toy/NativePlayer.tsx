import { useEffect, useLayoutEffect, useState } from 'react';
import { NativeToyPlatform } from './native.client';
import { ToyPlayer } from './ToyPlayer';

export function NativePlayer({ boot }: { boot?: ToyBoot }) {
  const [platform] = useState(() => new NativeToyPlatform());
  useLayoutEffect(() => { boot?.reached(4); }, [boot]);
  useEffect(() => platform.connect(), [platform]);
  return <ToyPlayer platform={platform} startup={boot ? {
    rendererReady: () => boot.reached(5),
    ready: () => boot.reached(6),
    failed: (rendererReady, reason) => boot.fail(rendererReady ? 6 : 5, reason),
  } : undefined} />;
}
