import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { Permission } from 'picsur-shared/dist/dto/permissions.enum';
import { UserService } from '../../services/api/user.service';
import { PermissionService } from '../../services/api/permission.service';
import { WorkspaceService } from '../../workspace.service';
@Component({
  selector: 'app-header',
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.scss'],
})
export class HeaderComponent {
  readonly permission = Permission;
  constructor(
    public router: Router,
    public user: UserService,
    public permissions: PermissionService,
    public workspace: WorkspaceService,
  ) {}
  can(p: Permission) {
    return this.permissions.snapshot.includes(p);
  }
  get gallery() {
    return this.router.url.startsWith('/images');
  }
  get settings() {
    return this.router.url.startsWith('/settings');
  }
  get home() {
    return this.can(Permission.ImageManage) ? '/images/1' : '/upload';
  }
  resetGallery() {
    if (this.gallery) this.workspace.home.next();
  }
  upload() {
    if (this.gallery) this.workspace.upload.next();
    else if (this.can(Permission.ImageManage))
      void this.router.navigate(['/images/1'], { queryParams: { upload: 1 } });
    else void this.router.navigate(['/upload']);
  }
}
