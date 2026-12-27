import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class WorkspaceService {
  readonly upload = new Subject<void>();
  readonly home = new Subject<void>();
  menu = false;
  theme = localStorage.getItem('picsur.appearance') ?? 'auto';
  private readonly system = matchMedia('(prefers-color-scheme: dark)');
  get dark() {
    return this.theme === 'auto' ? this.system.matches : this.theme === 'dark';
  }
  constructor() {
    this.apply();
    this.system.addEventListener('change', () => this.apply());
  }
  setTheme(value: string) {
    this.theme = value;
    localStorage.setItem('picsur.appearance', value);
    this.apply();
  }
  private apply() {
    document.documentElement.style.colorScheme = this.dark ? 'dark' : 'light';
    document.body.style.colorScheme = this.dark ? 'dark' : 'light';
    document.body.classList.toggle('px-light', !this.dark);
  }
}
