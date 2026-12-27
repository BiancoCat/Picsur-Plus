import { Permission } from 'picsur-shared/dist/dto/permissions.enum';
import { PermissionService } from '../../../services/api/permission.service';
import { Router } from '@angular/router';
import { UserService } from '../../../services/api/user.service';
import { WorkspaceService } from '../../../workspace.service';
import { Component } from '@angular/core';
import { DecodedPref } from 'picsur-shared/dist/dto/preferences.dto';
import { Observable } from 'rxjs';
import {
  UsrPreferenceFriendlyNames,
  UsrPreferenceHelpText,
} from '../../../i18n/usr-pref.i18n';
import { UsrPrefService } from '../../../services/api/usr-pref.service';

@Component({
  templateUrl: './settings-general.component.html',
})
export class SettingsGeneralComponent {
  private readonly translator = UsrPreferenceFriendlyNames;
  private readonly helpTranslator = UsrPreferenceHelpText;

  public getName(key: string) {
    return (this.translator as any)[key] ?? key;
  }

  public getHelpText(key: string) {
    return (this.helpTranslator as any)[key] ?? '';
  }

  preferences: Observable<DecodedPref[]>;

  readonly themes = [
    { name: '跟随系统', value: 'auto' },
    { name: '浅色', value: 'light' },
    { name: '深色', value: 'dark' },
  ];
  async logout() {
    await this.user.logout();
    await this.router.navigateByUrl('/user/login');
  }
  get hasGallery() {
    return this.permissions.snapshot.includes(Permission.ImageManage);
  }
  constructor(
    private permissions: PermissionService,
    public user: UserService,
    private router: Router,
    public workspace: WorkspaceService,
    public readonly usrPrefService: UsrPrefService,
  ) {
    this.preferences = usrPrefService.live;
  }
}
