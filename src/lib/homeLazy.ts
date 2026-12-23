import { createElement, lazy, type ComponentProps, type ComponentType, type ReactElement } from 'react';
import { quietly } from './staleChunkReload';

const failed: (() => void)[] = [];

/** lazy() for a part of Home. React keeps a rejected lazy() for good, so after
 *  a failed load the next attempt needs a new one (NCC#510). */
export function homeLazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  const make = (run: typeof load) =>
    lazy(() =>
      run().catch((e: unknown) => {
        failed.push(() => {
          // A retry never reloads the page.
          Current = make(() => quietly(load));
        });
        throw e;
      }),
    ) as unknown as ComponentType<object>;
  let Current = make(load);
  return (props: ComponentProps<T>): ReactElement => createElement(Current, props as object);
}

/** Make every part that failed loadable again. */
export function renewFailedParts(): void {
  failed.splice(0).forEach((renew) => renew());
}
