import { Component, Input } from '@angular/core';
import { FormControl } from '@angular/forms';
@Component({
  selector: 'values-picker',
  templateUrl: './values-picker.component.html',
  styleUrls: ['./values-picker.component.scss'],
})
export class ValuesPickerComponent {
  @Input() name = '';
  @Input('selection-list') fullSelection: string[] = [];
  @Input('control') myControl: FormControl;
  @Input('disabled-list') disabledSelection: string[] = [];
  @Input('value-mapper') valueMapper: (value: string) => string = (value) =>
    value;
  isDisabled(value: string) {
    return this.disabledSelection?.includes(value) || this.myControl.disabled;
  }
  toggle(value: string) {
    if (this.isDisabled(value)) return;
    const items: string[] = this.myControl.value;
    this.myControl.setValue(
      items.includes(value)
        ? items.filter((item) => item !== value)
        : [...items, value],
    );
    this.myControl.markAsDirty();
  }
}
