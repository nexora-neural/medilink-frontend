import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../../core/auth.service';
import { PrescriptionItemInput } from '../models/prescription-api.model';

export type PrescriptionLibraryType = 'favourite' | 'template';

export interface PrescriptionLibraryEntry {
  id: string;
  name: string;
  template_type: PrescriptionLibraryType;
  items: PrescriptionItemInput[];
}

@Injectable({ providedIn: 'root' })
export class PrescriptionLibraryApi {
  private readonly auth = inject(AuthService);

  list(page: number) {
    return this.auth.getAuthorized<{ items: PrescriptionLibraryEntry[]; total: number }>(
      `me/prescription-templates?status=active&page=${page}&page_size=20`,
    );
  }

  create(name: string, templateType: PrescriptionLibraryType, items: PrescriptionItemInput[]) {
    return this.auth.postAuthorized('me/prescription-templates', {
      name,
      template_type: templateType,
      items,
    });
  }

  update(id: string, name: string, items?: PrescriptionItemInput[]) {
    return this.auth.patchAuthorized(`prescription-templates/${encodeURIComponent(id)}`, {
      name,
      ...(items && { items }),
    });
  }

  archive(id: string, reason: string) {
    return this.auth.postAuthorized(`prescription-templates/${encodeURIComponent(id)}/archive`, {
      reason,
    });
  }
}
