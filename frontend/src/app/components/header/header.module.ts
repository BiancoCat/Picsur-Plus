import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import {
  LucideAngularModule,
  Images,
  Settings,
  Moon,
  Sun,
  Upload,
  Menu,
  X,
  LogIn,
} from 'lucide-angular';
import { HeaderComponent } from './header.component';
@NgModule({
  imports: [
    CommonModule,
    RouterModule,
    LucideAngularModule.pick({
      Images,
      Settings,
      Moon,
      Sun,
      Upload,
      Menu,
      X,
      LogIn,
    }),
  ],
  declarations: [HeaderComponent],
  exports: [HeaderComponent],
})
export class HeaderModule {}
