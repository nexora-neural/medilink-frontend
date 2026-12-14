import { DatePipe, DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { ActiveRoleService } from '../../../core/context/active-role.service';
import {
  PRESCRIPTION_PDF_EXPORT,
  PrescriptionPdfExportRecord,
  prescriptionPdfExportProblems,
} from './prescription-pdf-export.models';

type ExportPageState = 'loading' | 'ready' | 'empty' | 'error' | 'denied';

import { AppButton } from '../../../shared/components/button/button';
import { AppCard } from '../../../shared/components/card/card';
import { AppBadge } from '../../../shared/components/badge/badge';
import { PageHeader } from '../../../shared/components/page-header/page-header';
import { ShortReferencePipe } from '../../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-prescription-pdf-export',
  standalone: true,
  imports: [ShortReferencePipe, DatePipe, RouterLink, AppButton, AppCard, AppBadge, PageHeader],
  templateUrl: './prescription-pdf-export.html',
  styleUrl: './prescription-pdf-export.scss',
})
export class PrescriptionPdfExport {
  private readonly route = inject(ActivatedRoute);
  private readonly roles = inject(ActiveRoleService);
  private readonly port = inject(PRESCRIPTION_PDF_EXPORT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly previewHeading = viewChild<ElementRef<HTMLHeadingElement>>('previewHeading');
  private request = 0;
  private destroyed = false;

  readonly state = signal<ExportPageState>('loading');
  readonly record = signal<PrescriptionPdfExportRecord | null>(null);
  readonly downloading = signal(false);
  readonly downloadError = signal('');
  readonly downloadMessage = signal('');
  readonly permitted = computed(
    () => this.roles.activeRole() === 'Doctor' && this.roles.roles().includes('Doctor'),
  );
  readonly problems = computed(() => {
    const record = this.record();
    return record ? prescriptionPdfExportProblems(record) : [];
  });
  readonly canDownload = computed(
    () =>
      this.permitted() &&
      this.state() === 'ready' &&
      !!this.record() &&
      this.problems().length === 0 &&
      !this.downloading(),
  );

  constructor() {
    afterRenderEffect(() => {
      if (this.state() === 'ready' && this.record()) {
        this.previewHeading()?.nativeElement.focus();
      }
    });

    effect(() => {
      if (!this.permitted()) {
        this.request++;
        this.record.set(null);
        this.state.set('denied');
        this.downloading.set(false);
        this.downloadError.set('');
        this.downloadMessage.set('');
      }
    });

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.request++;
    });

    this.roles.workspaceChanges$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.request++;
      this.record.set(null);
      this.downloading.set(false);
      this.downloadError.set('');
      this.downloadMessage.set('');
      this.state.set('denied');
    });

    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => void this.load());
  }

  get consultationId(): string | null {
    return this.route.snapshot.queryParamMap.get('consultationId');
  }

  async load(): Promise<void> {
    const request = ++this.request;
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    this.record.set(null);
    this.downloading.set(false);
    this.downloadError.set('');
    this.downloadMessage.set('');

    if (!this.permitted()) {
      this.state.set('denied');
      return;
    }
    if (!id) {
      this.state.set('empty');
      return;
    }

    this.state.set('loading');

    try {
      const result = await this.port.load(id);
      if (!this.current(request)) return;
      this.record.set(result);
      this.state.set(result ? 'ready' : 'empty');
    } catch (error) {
      if (!this.current(request)) return;
      this.state.set(isDenied(error) ? 'denied' : 'error');
    }
  }

  async downloadPdf(): Promise<void> {
    this.downloadError.set('');
    this.downloadMessage.set('');

    if (this.downloading()) return;
    if (!this.canDownload()) {
      this.downloadError.set('This prescription is not available for export.');
      return;
    }

    const currentRecord = this.record()!;
    const id = currentRecord.prescription.id;
    const request = this.request;
    this.downloading.set(true);

    try {
      const latest = await this.port.load(id);
      if (!this.current(request)) return;
      if (!latest) {
        this.record.set(null);
        this.state.set('empty');
        this.downloadError.set('This prescription is no longer available. No PDF was downloaded.');
        return;
      }

      this.record.set(latest);
      if (JSON.stringify(latest) !== JSON.stringify(currentRecord)) {
        this.downloadError.set(
          'The saved prescription changed. The latest version is loaded; review it and download again.',
        );
        return;
      }
      if (prescriptionPdfExportProblems(latest).length) {
        this.downloadError.set(
          'This prescription is no longer eligible for export. No PDF was downloaded.',
        );
        return;
      }

      const artifact = await this.port.download(id);
      if (!this.current(request)) return;
      this.saveBlob(artifact.blob, artifact.filename);
      this.downloadMessage.set(`PDF downloaded: ${artifact.filename}`);
    } catch (error) {
      if (this.current(request)) {
        if (isDenied(error)) {
          this.record.set(null);
          this.state.set('denied');
        }
        this.downloadError.set(downloadFailureMessage(error));
      }
    } finally {
      if (this.current(request)) this.downloading.set(false);
    }
  }

  retry(): void {
    if (!this.permitted() || this.state() !== 'error') return;
    void this.load();
  }

  private saveBlob(blob: Blob, filename: string): void {
    const view = this.document.defaultView;
    if (!view || typeof URL.createObjectURL !== 'function') {
      throw new Error('This browser cannot download the PDF.');
    }

    const objectUrl = URL.createObjectURL(blob);
    const link = this.document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.hidden = true;
    this.document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
      view.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    }
  }

  private current(request: number): boolean {
    return !this.destroyed && request === this.request && this.permitted();
  }
}

function isDenied(error: unknown): boolean {
  return error instanceof HttpErrorResponse && [401, 403].includes(error.status);
}

function downloadFailureMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return error instanceof Error
      ? error.message
      : 'The PDF could not be downloaded. No file was saved.';
  }

  if ([401, 403, 404].includes(error.status)) {
    return 'You no longer have access to this prescription. No PDF was downloaded.';
  }
  if (error.status === 422) {
    return 'The prescription could not be exported. Reload it and check its saved details.';
  }
  if ([0, 429, 500, 502, 503, 504].includes(error.status)) {
    return 'The PDF service is unavailable. No PDF was downloaded. Try again shortly.';
  }
  return 'The PDF could not be downloaded. No file was saved.';
}
