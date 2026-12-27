import { Component, EventEmitter, Input, Output } from '@angular/core';
import {
  GalleryConfig,
  GalleryStore,
  GalleryResult,
  StoreDetails,
  StoreLookup,
  StoreOperation,
  StoreAction,
} from 'picsur-shared/dist/dto/api/gallery.dto';
import { IsFailure, ThrowIfFailed } from 'picsur-shared/dist/types/failable';
import { ApiService } from '../../services/api/api.service';
type Store = GalleryConfig['stores'][number];
type StoreType = GalleryStore['kind'];
function blankStore(kind: StoreType): GalleryStore {
  return {
    name: '',
    kind,
    endpoint: '',
    access: '',
    secret: '',
    prefix: 'picsur',
    region: 'us-east-1',
    bucket: '',
    pathStyle: true,
  };
}
@Component({
  selector: 'storage-settings',
  templateUrl: './storage-settings.component.html',
  styleUrls: ['./storage-settings.component.scss'],
})
export class StorageSettingsComponent {
  @Input({ required: true }) data: GalleryConfig;
  @Input() admin = false;
  @Output() changed = new EventEmitter<void>();
  readonly types: {
    kind: StoreType;
    icon: string;
    name: string;
    label: string;
  }[] = [
    { kind: 'webdav', icon: 'network', name: 'WebDAV', label: '直接连接 NAS' },
    { kind: 's3', icon: 'cloud', name: 'S3 兼容桶', label: '对象存储服务' },
    {
      kind: 'local',
      icon: 'hard-drive',
      name: '本地 / SMB',
      label: '已挂载的目录',
    },
  ];
  readonly kinds: Record<string, string> = {
    db: '数据库',
    s3: 'S3 兼容桶',
    webdav: 'WebDAV',
    local: '本地 / SMB',
  };
  readonly icons: Record<string, string> = {
    db: 'database',
    s3: 'cloud',
    webdav: 'network',
    local: 'hard-drive',
  };

  store = blankStore('webdav');
  adding = false;
  editing?: { id: string; initial: StoreDetails };
  removing?: Store;
  busy = false;
  pending = '';
  message = '';
  error = '';
  testedForm = '';
  constructor(private api: ApiService) {}
  get sameTarget() {
    const old = this.editing?.initial,
      s = this.store;
    return (
      !!old &&
      s.endpoint.trim() === old.endpoint &&
      s.access === old.access &&
      (s.kind !== 's3' ||
        (s.bucket === old.bucket && s.pathStyle === old.pathStyle))
    );
  }
  get canTest() {
    const s = this.store;
    return (
      !this.busy &&
      /^[a-zA-Z0-9_-]{1,100}$/.test(s.prefix) &&
      (s.kind === 'local' ||
        (!!s.endpoint.trim() &&
          !!s.access &&
          (!!s.secret || this.sameTarget) &&
          (s.kind !== 's3' || (!!s.region && !!s.bucket))))
    );
  }
  get canSave() {
    return this.canTest && !!this.store.name.trim();
  }
  get locked() {
    return !!this.editing?.initial.hasObjects;
  }
  startStorage(type: StoreType) {
    if (this.busy || this.editing || (this.adding && this.store.kind === type))
      return;
    this.store = {
      ...blankStore(type),
      name: this.store.name,
      prefix: this.store.prefix,
    };
    this.adding = true;
    this.clear();
  }
  clear() {
    this.error = this.message = this.testedForm = '';
    this.removing = undefined;
    window.scrollTo(0, 0);
  }
  cancel() {
    this.store = blankStore('webdav');
    this.editing = undefined;
    this.adding = false;
    this.clear();
  }
  confirmDelete(s: Store) {
    this.error = this.message = '';
    this.removing = s;
  }
  private async perform(key: string, job: () => Promise<void>) {
    if (this.busy || !this.admin) return;
    this.error = this.message = this.testedForm = '';
    this.pending = key;
    this.busy = true;
    try {
      await job();
    } catch (e) {
      this.error = IsFailure(e)
        ? e.getReason()
        : '操作失败，请检查存储配置与连接';
      this.removing = undefined;
      window.scrollTo(0, 0);
    } finally {
      this.pending = '';
      this.busy = false;
    }
  }
  private async operation(action: StoreAction) {
    ThrowIfFailed(
      await this.api.post(
        StoreOperation,
        GalleryResult,
        '/api/gallery/storage/manage',
        { action },
      ).result,
    );
  }
  editStore(s: Store) {
    return this.perform('edit:' + s.id, async () => {
      const details = ThrowIfFailed(
        await this.api.post(
          StoreLookup,
          StoreDetails,
          '/api/gallery/storage/details',
          { id: s.id },
        ).result,
      );
      this.editing = { id: s.id, initial: details };
      this.store = GalleryStore.create({ ...details, secret: '' });
      this.adding = true;
      this.clear();
    });
  }
  async run(s: Store, type: 'default' | 'test' | 'delete') {
    if (type === 'delete' && this.removing?.id !== s.id) return;
    this.removing = undefined;
    return this.perform(type + ':' + s.id, async () => {
      const start = Date.now();
      await this.operation({ type, id: s.id });
      if (type === 'test') {
        this.message =
          s.name +
          (s.id === 'db' ? ' 连接正常' : ' 已通过写入、读回和删除测试') +
          ' · ' +
          (Date.now() - start) +
          ' ms';
      } else {
        this.message =
          type === 'default'
            ? s.name + ' 已设为全站默认存储，已有文件的位置保持不变。'
            : '已移除「' + s.name + '」的连接配置。';
        this.changed.emit();
      }
      window.scrollTo(0, 0);
    });
  }
  submit(testOnly = false) {
    if (testOnly ? !this.canTest : !this.canSave) return;
    return this.perform(testOnly ? 'probe' : 'save', async () => {
      const config = {
        ...this.store,
        endpoint: this.store.endpoint.trim(),
        name: this.store.name.trim() || '连接测试',
      };
      if (testOnly) {
        await this.operation({ type: 'probe', config, id: this.editing?.id });
        this.testedForm = '读写和删除测试通过，尚未保存。';
        return;
      }
      if (this.editing)
        await this.operation({ type: 'update', id: this.editing.id, config });
      else
        ThrowIfFailed(
          await this.api.post(
            GalleryStore,
            GalleryResult,
            '/api/gallery/storage',
            config,
          ).result,
        );
      const notice = this.editing
        ? ' 的配置已更新。'
        : ' 已添加，可以设为默认或分配到分组。';
      this.cancel();
      this.message = config.name + notice;
      this.changed.emit();
    });
  }
}
