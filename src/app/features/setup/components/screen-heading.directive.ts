import { afterNextRender, Directive, ElementRef, inject } from '@angular/core';
import { SetupStore } from '../data/setup.store';

/**
 * The `h2` of an onboarding screen. After the person moves from one screen to another it takes focus, so a screen
 * reader announces the new screen; on the first load it leaves focus alone.
 */
@Directive({ selector: 'h2[appScreenHeading]', host: { tabindex: '-1' } })
export class ScreenHeadingDirective {
  constructor() {
    const store = inject(SetupStore);
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => {
      if (store.screenMoved()) element.focus();
    });
  }
}
