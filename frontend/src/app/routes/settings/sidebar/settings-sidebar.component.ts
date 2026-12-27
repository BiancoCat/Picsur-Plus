import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PRoutes } from '../../../models/dto/picsur-routes.dto';
import { PermissionService } from '../../../services/api/permission.service';
import { UserService } from '../../../services/api/user.service';
import { WorkspaceService } from '../../../workspace.service';

@Component({
  templateUrl: './settings-sidebar.component.html',
  styleUrls: ['./settings-sidebar.component.scss'],
})
export class SettingsSidebarComponent {
  sections: { title: string; links: PRoutes }[] = [];
  constructor(
    public workspace: WorkspaceService,
    public user: UserService,
    private router: Router,
    route: ActivatedRoute,
    permissions: PermissionService,
  ) {
    const links: PRoutes = route.routeConfig?.children ?? [];
    permissions.live.pipe(takeUntilDestroyed()).subscribe((list) => {
      this.sections = ['个人', '图库', '接入', '管理']
        .map((title) => ({
          title,
          links: links.filter(
            (r) =>
              r.data?.page?.category === title &&
              r.data.permissions?.every((p) => list.includes(p)),
          ),
        }))
        .filter((s) => s.links.length);
    });
  }
  async logout() {
    await this.user.logout();
    await this.router.navigateByUrl('/user/login');
  }
}
