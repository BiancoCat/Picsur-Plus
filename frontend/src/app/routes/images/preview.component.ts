import {
  Component,
  OnChanges,
  OnDestroy,
  Input,
  ElementRef,
} from '@angular/core';
import { ApiService } from '../../services/api/api.service';
import { HasFailed } from 'picsur-shared/dist/types/failable';

@Component({
  selector: 'gallery-preview',
  template: ` @if (src) {
      <img [src]="src" [alt]="name" />
    } @else if (error) {
      <lucide-icon name="file-image" aria-label="预览失败"></lucide-icon>
    } @else {
      <lucide-icon name="loader-circle" aria-label="加载中"></lucide-icon>
    }`,
  styles: [
    `
      :host {
        display: grid;
        place-items: center;
        overflow: hidden;
      }
      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        min-height: 0;
      }
      :host(.full) img {
        object-fit: contain;
      }
    `,
  ],
})
export class PreviewComponent implements OnChanges, OnDestroy {
  @Input() id = '';
  @Input() name = '';
  @Input() width = 560;
  src = '';
  error = false;
  private stop?: () => void;
  private observer?: IntersectionObserver;
  constructor(
    private api: ApiService,
    private host: ElementRef,
  ) {}
  ngOnChanges() {
    this.release();
    this.error = false;
    this.observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        this.observer?.disconnect();
        const request = this.api.getBuffer(
          '/i/' + this.id + '.webp?width=' + this.width + '&shrinkonly=yes',
        );
        this.stop = request.cancel;
        request.result.then((r) => {
          if (this.stop !== request.cancel) return;
          if (HasFailed(r)) {
            this.error = true;
            return;
          }
          this.src = URL.createObjectURL(
            new Blob([r.buffer], { type: 'image/webp' }),
          );
        });
      },
      { rootMargin: '100px' },
    );
    this.observer.observe(this.host.nativeElement);
  }
  private release() {
    this.observer?.disconnect();
    this.stop?.();
    this.stop = undefined;
    if (this.src) URL.revokeObjectURL(this.src);
    this.src = '';
  }
  ngOnDestroy() {
    this.release();
  }
}
