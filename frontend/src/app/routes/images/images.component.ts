import { PolicyForm } from '../../models/policy-form';
import { WorkspaceService } from '../../workspace.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Component, OnInit, HostListener, OnDestroy } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import {
  GalleryAction,
  GalleryData,
  GalleryEdit,
  GalleryResult,
  Group,
  Photo,
  inherited,
} from 'picsur-shared/dist/dto/api/gallery.dto';
import { FileType2Ext, ImageFileType } from 'picsur-shared/dist/dto/mimes.dto';
import {
  HasFailed,
  ThrowIfFailed,
  IsFailure,
} from 'picsur-shared/dist/types/failable';
import { ImageService } from '../../services/api/image.service';
import { UserService } from '../../services/api/user.service';
import { ApiService } from '../../services/api/api.service';

type Section = 'all' | 'albums' | 'album' | 'group' | 'bin';
type Panel =
  | 'upload'
  | 'album'
  | 'detail'
  | 'move'
  | 'member'
  | 'trash'
  | 'share'
  | 'policy'
  | '';
type Album = GalleryData['albums'][number];
@Component({
  templateUrl: './images.component.html',
  styleUrls: ['./images.component.scss'],
})
export class ImagesComponent extends PolicyForm implements OnInit, OnDestroy {
  data: GalleryData = {
    groups: [],
    photos: [],
    albums: [],
    stores: [],
    defaultStorage: 'db',
    links: [],
    settings: { folder: null, days: 30, dedup: true },
  };
  view: Section = 'all';
  panel: Panel = '';
  message = '';
  error = '';
  busy = false;
  loading = true;
  group: Group | null = null;
  album: Album | null = null;
  photo?: Photo;
  target: string | null = null;
  collapsed = new Set<string>();
  selected = new Set<string>();
  multi = false;
  list = false;
  name = '';
  albumId = '';
  migrate = false;
  preserve = true;
  hours = 24;
  files: File[] = [];
  page = 1;
  pageSize = 36;
  active: Photo[] = [];
  trash: Photo[] = [];
  photos: Photo[] = [];
  folders: { group: Group; level: number; children: boolean; total: number }[] =
    [];
  covers = new Map<string, Photo[]>();
  private timer?: number;
  constructor(
    public user: UserService,
    public workspace: WorkspaceService,
    private api: ApiService,
    private images: ImageService,
    private router: Router,
    private route: ActivatedRoute,
  ) {
    super();
    workspace.upload
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.open('upload'));
    workspace.home.pipe(takeUntilDestroyed()).subscribe(() => this.go('all'));
  }
  ngOnInit() {
    this.page = Math.max(
      1,
      Number(this.route.snapshot.paramMap.get('page')) || 1,
    );
    void this.load().then(() => {
      const group = this.data.groups.find(
        (g) => g.id === this.route.snapshot.queryParamMap.get('folder'),
      );
      if (group) this.go('group', group);
      if (this.route.snapshot.queryParamMap.has('upload')) {
        this.open('upload');
        void this.router.navigate([], {
          relativeTo: this.route,
          replaceUrl: true,
        });
      }
    });
  }
  ngOnDestroy() {
    clearTimeout(this.timer);
  }
  get pages() {
    return Math.max(1, Math.ceil(this.photos.length / this.pageSize));
  }
  get visible() {
    return this.photos.slice(
      (this.page - 1) * this.pageSize,
      this.page * this.pageSize,
    );
  }
  get title() {
    return (
      this.group?.name ??
      this.album?.name ??
      {
        all: '全部图片',
        albums: '我的相册',
        album: '相册',
        group: '分组',
        bin: '回收站',
      }[this.view]
    );
  }
  prefs(id: string | null) {
    return inherited(this.data.groups, id, this.data.defaultStorage);
  }
  provider(id: string) {
    return this.data.stores.find((s) => s.id === id)?.name ?? '未知存储';
  }
  effective(p: Photo) {
    return p.policy ?? this.prefs(p.folder).policy;
  }
  get links() {
    return this.data.links.filter((l) => l.image === this.photo?.id);
  }
  get movingIds() {
    return [...this.selected];
  }
  get canSubmit() {
    if (this.panel === 'upload') return this.files.length > 0;

    if (this.panel === 'album' || (this.panel === 'member' && !this.albumId))
      return !!this.name.trim();
    return true;
  }
  get panelName() {
    return {
      upload: '上传图片',

      album: '新建相册',
      detail: this.photo ? this.nameOf(this.photo) : '图片详情',
      move: '移动图片',
      member: '加入相册',
      trash: '移入回收站',
      share: '新建分享链接',
      policy: '图片访问策略',
      '': '',
    }[this.panel];
  }
  get submitLabel() {
    return {
      upload: '开始上传',

      album: '创建相册',
      detail: '',
      move: '确认移动',
      member: '加入相册',
      trash: '移入回收站',
      share: '创建链接',
      policy: '保存策略',
      '': '',
    }[this.panel];
  }
  back() {
    if (
      this.photo &&
      this.panel !== 'detail' &&
      ['move', 'member', 'trash', 'policy', 'share'].includes(this.panel)
    )
      this.open('detail');
    else if (this.multi) {
      this.panel = '';
      this.error = '';
    } else this.close();
  }
  get moving() {
    return this.data.photos.filter((p) => this.selected.has(p.id));
  }
  get different() {
    return this.moving.filter(
      (p) => p.storage !== this.prefs(this.target).storage,
    ).length;
  }
  get changed() {
    return this.moving.filter(
      (p) =>
        !p.policy &&
        JSON.stringify(this.effective(p)) !==
          JSON.stringify(this.prefs(this.target).policy),
    ).length;
  }
  size(n: number) {
    return n > 1048575
      ? (n / 1048576).toFixed(1) + ' MB'
      : Math.max(1, Math.round(n / 1024)) + ' KB';
  }
  ext(p: Photo) {
    const result = FileType2Ext(p.filetype);
    return HasFailed(result) ? '' : '.' + result;
  }
  nameOf(p: Photo) {
    return p.name + this.ext(p);
  }
  url(p: Photo, token?: string) {
    return (
      this.images.GetImageURL(p.id, ImageFileType.WEBP, true) +
      (token ? '?share=' + token : '')
    );
  }
  async copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      this.message = '已复制到剪贴板';
    } catch {
      window.prompt('复制链接', text);
    }
  }
  async logout() {
    await this.user.logout();
    await this.router.navigateByUrl('/user/login');
  }
  async load() {
    try {
      this.data = ThrowIfFailed(
        await this.api.get(GalleryData, '/api/gallery').result,
      );
      this.group =
        this.data.groups.find((g) => g.id === this.group?.id) ?? null;
      this.album =
        this.data.albums.find((a) => a.id === this.album?.id) ?? null;
      this.photo = this.data.photos.find((p) => p.id === this.photo?.id);
      this.refresh();
    } catch {
      this.error = '图库加载失败，请检查连接或登录状态';
    } finally {
      this.loading = false;
    }
  }
  refresh() {
    const now = Date.now(),
      live = this.data.photos.filter(
        (p) => !p.expires || p.expires.getTime() > now,
      );
    const expiry = live.reduce(
      (t, p) => Math.min(t, p.expires?.getTime() ?? Infinity),
      Infinity,
    );
    clearTimeout(this.timer);
    if (Number.isFinite(expiry))
      this.timer = window.setTimeout(
        () => this.refresh(),
        Math.min(2147483000, expiry - now + 50),
      );
    this.active = live.filter((p) => !p.trashed);
    this.trash = live.filter((p) => !!p.trashed);
    this.covers.clear();
    const byId = new Map(this.active.map((p) => [p.id, p]));
    for (const a of this.data.albums)
      this.covers.set(
        a.id,
        a.items.map((id) => byId.get(id)).filter((p): p is Photo => !!p),
      );
    const tree = new Map<string | null, Group[]>(),
      counts = new Map<string, number>();
    for (const g of this.data.groups) {
      const kids = tree.get(g.parent) ?? [];
      kids.push(g);
      tree.set(g.parent, kids);
    }
    for (const p of this.active)
      if (p.folder) counts.set(p.folder, (counts.get(p.folder) ?? 0) + 1);
    this.folders = [];
    const subset = new Set<string>();
    const walk = (
      parent: string | null,
      level: number,
      visible: boolean,
      included: boolean,
    ): number => {
      let total = 0;
      for (const g of tree.get(parent) ?? []) {
        const include = included || g.id === this.group?.id;
        if (include) subset.add(g.id);
        const item = {
          group: g,
          level,
          children: tree.has(g.id),
          total: counts.get(g.id) ?? 0,
        };
        if (visible) this.folders.push(item);
        item.total += walk(
          g.id,
          level + 1,
          visible && !this.collapsed.has(g.id),
          include,
        );
        total += item.total;
      }
      return total;
    };
    walk(null, 0, true, false);
    this.photos = this.group
      ? this.active.filter((p) => p.folder && subset.has(p.folder))
      : this.album
        ? (this.covers.get(this.album.id) ?? [])
        : this.view === 'bin'
          ? this.trash
          : this.active;
    this.page = Math.min(this.page, this.pages);
  }
  toggleGroup(g: Group) {
    this.collapsed.has(g.id)
      ? this.collapsed.delete(g.id)
      : this.collapsed.add(g.id);
    this.refresh();
  }
  go(view: Section, g: Group | null = null, a: Album | null = null) {
    this.view = view;
    this.group = g;
    this.album = a;
    this.page = 1;
    this.close();
    this.workspace.menu = false;
    this.message = '';
    this.refresh();
  }
  close() {
    this.panel = '';
    this.selected.clear();
    this.multi = false;
    this.error = '';
    this.files = [];
    this.photo = undefined;
  }
  toggle(p: Photo) {
    this.selected.has(p.id)
      ? this.selected.delete(p.id)
      : this.selected.add(p.id);
  }
  selectPage() {
    const remove = this.visible.every((p) => this.selected.has(p.id));
    for (const p of this.visible)
      remove ? this.selected.delete(p.id) : this.selected.add(p.id);
  }
  pick(p: Photo) {
    if (this.multi) {
      this.toggle(p);
      return;
    }
    this.photo = p;
    this.selected = new Set([p.id]);
    this.open('detail');
  }
  open(panel: Panel) {
    if (this.busy) return;
    if (['upload', 'album'].includes(panel)) {
      this.photo = undefined;
      this.multi = false;
      this.selected.clear();
    }
    this.workspace.menu = false;
    this.error = this.message = '';
    this.panel = panel;
    this.name = '';
    this.target = this.group?.id ?? null;
    if (panel === 'move') {
      this.preserve = true;
      this.migrate = false;
    }
    if (panel === 'upload' && !this.group)
      this.target = this.data.settings.folder;
    if (panel === 'member') this.albumId = this.data.albums[0]?.id ?? '';
    if (panel === 'policy') this.setPolicy(this.photo?.policy ?? null);
    if (panel === 'share') {
      this.setPolicy({ mode: 'public', domains: [], empty: true });
      this.hours = 24;
    }
  }
  editGroup(g?: Group, parent: string | null = null) {
    void this.router.navigate(['/settings/groups'], {
      queryParams: { edit: g?.id ?? 'new', parent, from: 'gallery' },
    });
  }
  async edit(action: GalleryAction, stay = false) {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      ThrowIfFailed(
        await this.api.post(GalleryEdit, GalleryResult, '/api/gallery/edit', {
          action,
        }).result,
      );
      if (action.type === 'move') {
        this.go(
          action.folder ? 'group' : 'all',
          this.data.groups.find((g) => g.id === action.folder) ?? null,
        );
      } else if (action.type === 'album') this.go('albums');
      else if (stay) this.panel = 'detail';
      else this.close();
      await this.load();
      this.message =
        action.type === 'trash'
          ? action.restore
            ? '已恢复到原分组'
            : '已移入回收站'
          : '已保存';
    } catch (e) {
      this.error = IsFailure(e) ? e.getReason() : '无法保存修改，请重试';
    } finally {
      this.busy = false;
    }
  }
  submit() {
    const ids = [...this.selected];
    try {
      switch (this.panel) {
        case 'album':
          return this.edit({ type: 'album', name: this.name });
        case 'member':
          if (!this.albumId)
            return this.edit({ type: 'album', name: this.name, ids });
          return this.edit({
            type: 'member',
            ids,
            album: this.albumId,
            remove: false,
          });
        case 'move':
          return this.edit({
            type: 'move',
            ids,
            folder: this.target,
            migrate: this.different > 0 && this.migrate,
            preserve: this.preserve,
          });
        case 'trash':
          return this.edit({ type: 'trash', ids, restore: false });
        case 'policy':
          return this.edit(
            { type: 'policy', id: ids[0], policy: this.rule() },
            true,
          );
        case 'share':
          return this.edit(
            {
              type: 'share',
              id: ids[0],
              policy: this.rule()!,
              hours: this.hours,
            },
            true,
          );
        case 'upload':
          return this.upload();
        default:
          return;
      }
    } catch (e) {
      this.error = (e as Error).message;
      return;
    }
  }
  restore() {
    return this.edit({ type: 'trash', ids: [...this.selected], restore: true });
  }
  choose(files: FileList | null) {
    if (files) this.files = Array.from(files);
  }
  @HostListener('document:paste', ['$event']) paste(e: ClipboardEvent) {
    if (
      !this.busy &&
      (!this.panel || this.panel === 'upload') &&
      e.clipboardData?.files.length
    ) {
      this.open('upload');
      this.choose(e.clipboardData.files);
    }
  }
  drop(e: DragEvent) {
    e.preventDefault();
    if (this.busy || !e.dataTransfer?.files.length) return;
    this.open('upload');
    this.choose(e.dataTransfer.files);
  }
  async upload() {
    if (!this.files.length) return;
    this.busy = true;
    this.error = '';
    const pending: File[] = [];
    for (const [i, file] of this.files.entries()) {
      this.message = '正在上传 ' + (i + 1) + ' / ' + this.files.length;
      try {
        const r = await this.images.UploadImage(file, this.target);
        if (HasFailed(r)) pending.push(file);
      } catch {
        pending.push(file);
      }
    }
    this.busy = false;
    if (pending.length) {
      this.files = pending;
      this.message = '';
      this.error =
        pending.length + ' 个文件未上传，请检查文件类型、大小或存储连接后重试';
    } else {
      this.go(
        this.target ? 'group' : 'all',
        this.data.groups.find((g) => g.id === this.target) ?? null,
      );
      this.message = '上传完成';
    }
    await this.load();
  }
}
