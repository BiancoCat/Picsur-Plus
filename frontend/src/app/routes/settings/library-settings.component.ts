import { UsrPreference } from 'picsur-shared/dist/dto/usr-preferences.enum';
import { UsrPrefService } from '../../services/api/usr-pref.service';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  GalleryAction,
  GalleryConfig,
  GalleryEdit,
  GalleryResult,
  Group,
  inherited,
} from 'picsur-shared/dist/dto/api/gallery.dto';
import { Permission } from 'picsur-shared/dist/dto/permissions.enum';
import { IsFailure, ThrowIfFailed } from 'picsur-shared/dist/types/failable';
import { PolicyForm } from '../../models/policy-form';
import { ApiService } from '../../services/api/api.service';
import { PermissionService } from '../../services/api/permission.service';

@Component({ templateUrl: './library-settings.component.html' })
export class LibrarySettingsComponent extends PolicyForm implements OnInit {
  get page() {
    return this.route.snapshot.routeConfig?.path;
  }
  get admin() {
    return this.permissions.snapshot.includes(Permission.SysPrefAdmin);
  }
  info?: GalleryConfig;
  sorted: Group[] = [];
  editing = false;
  draft: Group = {
    id: '',
    name: '',
    parent: null,
    storage: null,
    format: null,
    policy: null,
  };
  busy = false;
  error = '';
  message = '';
  keepOriginal: boolean | undefined;
  get original() {
    return this.userPrefs.snapshot.find(
      (p) => p.key === UsrPreference.KeepOriginal,
    )?.value;
  }
  constructor(
    private userPrefs: UsrPrefService,
    private router: Router,
    private route: ActivatedRoute,
    private api: ApiService,
    private permissions: PermissionService,
  ) {
    super();
  }
  async ngOnInit() {
    await this.load();
    const query = this.route.snapshot.queryParamMap;
    if (this.page === 'groups' && query.has('edit') && this.info) {
      const id = query.get('edit'),
        g = this.info.groups.find((x) => x.id === id);
      if (g || id === 'new') this.startGroup(g, query.get('parent'));
      else this.error = '分组不存在';
    }
  }
  async load() {
    try {
      this.info = ThrowIfFailed(
        await this.api.get(GalleryConfig, '/api/gallery/config').result,
      );
      this.sorted = [...this.info.groups].sort((a, b) =>
        this.prefs(a.id).path.localeCompare(this.prefs(b.id).path, 'zh-CN'),
      );
    } catch {
      this.error = '读取设置失败，请刷新后重试';
    }
  }
  prefs(id: string | null) {
    return inherited(this.info?.groups ?? [], id, this.info?.defaultStorage);
  }
  provider(id: string) {
    return this.info?.stores.find((s) => s.id === id)?.name ?? '未知存储';
  }
  startGroup(group?: Group, parent: string | null = null) {
    this.draft = group
      ? { ...group }
      : {
          id: '',
          name: '',
          parent: this.info?.groups.some((g) => g.id === parent)
            ? parent
            : null,
          storage: null,
          format: null,
          policy: null,
        };
    this.setPolicy(this.draft.policy);
    this.editing = true;
    this.reset();
  }
  reset() {
    this.message = this.error = '';
    window.scrollTo(0, 0);
  }
  cancel() {
    this.reset();
    this.editing = false;
    if (this.route.snapshot.queryParamMap.get('from') === 'gallery') {
      void this.router.navigate(['/images/1'], {
        queryParams: { folder: this.draft.id || this.draft.parent },
        replaceUrl: true,
      });
    }
  }
  async save() {
    if (this.busy || !this.info) return;
    this.busy = true;
    this.reset();
    try {
      const action: GalleryAction = this.editing
        ? {
            ...this.draft,
            type: 'group',
            id: this.draft.id || undefined,
            policy: this.rule(),
          }
        : { type: 'settings', ...this.info.settings };
      if (
        action.type === 'settings' &&
        this.keepOriginal !== undefined &&
        this.original !== this.keepOriginal
      ) {
        ThrowIfFailed(
          await this.userPrefs.setPreference(
            UsrPreference.KeepOriginal,
            this.keepOriginal,
          ),
        );
      }
      ThrowIfFailed(
        await this.api.post(GalleryEdit, GalleryResult, '/api/gallery/edit', {
          action,
        }).result,
      );
      this.cancel();
      this.message = '设置已保存';
      await this.load();
    } catch (e) {
      this.error = IsFailure(e)
        ? e.getReason()
        : e instanceof Error
          ? e.message
          : '保存失败';
    } finally {
      this.busy = false;
    }
  }
}
