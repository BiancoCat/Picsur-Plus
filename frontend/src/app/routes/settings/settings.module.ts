import { StorageSettingsComponent } from './storage-settings.component';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideAngularModule,
  Images,
  HardDrive,
  ShieldCheck,
  KeyRound,
  Monitor,
  SlidersHorizontal,
  Users,
  ContactRound,
  UserRound,
  LogOut,
  Server,
  Cloud,
  Folder,
  Plus,
  ArrowLeft,
  Check,
  ChevronRight,
  Pencil,
  ArrowRight,
  Database,
  CircleAlert,
  Network,
  Trash2,
  PlugZap,
  Star,
  LoaderCircle,
} from 'lucide-angular';
import { SettingsRoutingModule } from './settings.routing.module';
import { SettingsSidebarComponent } from './sidebar/settings-sidebar.component';
import { LibrarySettingsComponent } from './library-settings.component';
function chinesePaginator() {
  const i = new MatPaginatorIntl();
  i.itemsPerPageLabel = '每页条数';
  i.firstPageLabel = '首页';
  i.lastPageLabel = '末页';
  i.previousPageLabel = '上一页';
  i.nextPageLabel = '下一页';
  i.getRangeLabel = (page, size, total) =>
    total > 0
      ? page * size +
        1 +
        ' – ' +
        Math.min((page + 1) * size, total) +
        ' / ' +
        total
      : '共 0 条';
  return i;
}
@NgModule({
  providers: [{ provide: MatPaginatorIntl, useFactory: chinesePaginator }],
  declarations: [
    SettingsSidebarComponent,
    LibrarySettingsComponent,
    StorageSettingsComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    SettingsRoutingModule,
    LucideAngularModule.pick({
      Images,
      HardDrive,
      ShieldCheck,
      KeyRound,
      Monitor,
      SlidersHorizontal,
      Users,
      ContactRound,
      UserRound,
      LogOut,
      Server,
      Cloud,
      Folder,
      Plus,
      ArrowLeft,
      Check,
      ChevronRight,
      Pencil,
      ArrowRight,
      Database,
      CircleAlert,
      Network,
      Trash2,
      PlugZap,
      Star,
      LoaderCircle,
    }),
  ],
})
export default class SettingsRouteModule {}
