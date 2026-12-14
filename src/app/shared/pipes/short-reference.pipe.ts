import { Pipe, PipeTransform } from '@angular/core';
import { shortReference } from '../utils/short-reference';

@Pipe({
  name: 'shortReference',
  standalone: true,
  pure: true,
})
export class ShortReferencePipe implements PipeTransform {
  transform(value: string | null | undefined, prefix?: string): string {
    return shortReference(value, prefix);
  }
}
