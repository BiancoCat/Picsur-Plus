import { Component } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationError, Router } from '@angular/router';
import { UsageService } from './services/usage/usage.service';
import { WorkspaceService } from './workspace.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
  host: { class: 'px-app' },
})
export class AppComponent {
  constructor(
    router: Router,
    workspace: WorkspaceService,
    usage: UsageService,
  ) {
    void usage;
    router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationEnd) {
        workspace.menu = false;
        window.scrollTo(0, 0);
      } else if (
        event instanceof NavigationError &&
        event.error?.message?.startsWith('Cannot match any routes')
      ) {
        void router.navigate(['/error/404'], { replaceUrl: true });
      }
    });
  }
}
