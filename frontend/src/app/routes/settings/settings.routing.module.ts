import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { Permission } from 'picsur-shared/dist/dto/permissions.enum';
import { SettingsSidebarComponent } from './sidebar/settings-sidebar.component';
import { LibrarySettingsComponent } from './library-settings.component';
import { PermissionGuard } from '../../guards/permission.guard';
import { PRoutes } from '../../models/dto/picsur-routes.dto';

const children: PRoutes = [
  { path: '', pathMatch: 'full', redirectTo: 'general' },
  {
    path: 'general',
    loadChildren: () =>
      import('./general/settings-general.module').then((m) => m.default),
    data: {
      permissions: [Permission.Settings],
      page: { title: '账户与外观', icon: 'user-round', category: '个人' },
    },
  },
  {
    path: 'library',
    component: LibrarySettingsComponent,
    data: {
      permissions: [Permission.ImageManage],
      page: { title: '上传与回收站', icon: 'images', category: '图库' },
    },
  },
  {
    path: 'storage',
    component: LibrarySettingsComponent,
    data: {
      permissions: [Permission.ImageManage],
      page: { title: '存储位置', icon: 'hard-drive', category: '图库' },
    },
  },
  {
    path: 'groups',
    component: LibrarySettingsComponent,
    data: {
      permissions: [Permission.ImageManage],
      page: { title: '分组与防盗链', icon: 'shield-check', category: '图库' },
    },
  },
  {
    path: 'apikeys',
    loadChildren: () =>
      import('./apikeys/settings-apikeys.module').then((m) => m.default),
    data: {
      permissions: [Permission.ApiKey],
      page: { title: 'API 密钥', icon: 'key-round', category: '接入' },
    },
  },
  {
    path: 'sharex',
    loadChildren: () =>
      import('./sharex/settings-sharex.module').then((m) => m.default),
    data: {
      permissions: [Permission.ApiKey],
      page: { title: 'ShareX', icon: 'monitor', category: '接入' },
    },
  },
  {
    path: 'system',
    loadChildren: () =>
      import('./sys-pref/settings-sys-pref.module').then((m) => m.default),
    data: {
      permissions: [Permission.SysPrefAdmin],
      page: { title: '系统偏好', icon: 'sliders-horizontal', category: '管理' },
    },
  },
  {
    path: 'users',
    loadChildren: () =>
      import('./users/settings-users.module').then((m) => m.default),
    data: {
      permissions: [Permission.UserAdmin],
      page: { title: '用户管理', icon: 'users', category: '管理' },
    },
  },
  {
    path: 'roles',
    loadChildren: () =>
      import('./roles/settings-roles.module').then((m) => m.default),
    data: {
      permissions: [Permission.RoleAdmin],
      page: { title: '角色与权限', icon: 'contact-round', category: '管理' },
    },
  },
];
@NgModule({
  imports: [
    RouterModule.forChild([
      {
        path: '',
        component: SettingsSidebarComponent,
        children,
        canActivate: [PermissionGuard],
        canActivateChild: [PermissionGuard],
      },
    ]),
  ],
  exports: [RouterModule],
})
export class SettingsRoutingModule {}
