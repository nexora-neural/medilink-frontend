import { signal } from '@angular/core';
import jsQR from 'jsqr';

interface DetectedBarcode {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
}

type BarcodeDetectorConstructor = new (options?: { formats: string[] }) => BarcodeDetectorLike;

export type QrCameraStatus = 'idle' | 'requesting' | 'scanning' | 'found' | 'unsupported' | 'error';

/**
 * Shared camera and QR-decoding controller for patient doctor-QR flows.
 * Supports native BarcodeDetector with a canvas + jsQR fallback.
 */
export class QrCameraScanner {
  readonly status = signal<QrCameraStatus>('idle');
  readonly message = signal('');
  readonly starting = signal(false);

  private stream?: MediaStream;
  private detector?: BarcodeDetectorLike;
  private scanTimer?: ReturnType<typeof setTimeout>;
  private offscreenCanvas?: HTMLCanvasElement;
  private session = 0;
  private scanInProgress = false;
  private destroyed = false;

  async start(
    video: HTMLVideoElement | undefined,
    onDetected: (reference: string) => void,
  ): Promise<void> {
    if (this.destroyed || this.starting() || this.status() === 'scanning') {
      return;
    }

    this.starting.set(true);
    const session = ++this.session;
    this.message.set('');
    this.status.set('requesting');

    try {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (this.isCurrentSession(session)) {
          this.status.set('unsupported');
          this.message.set(
            'Camera access is not available in this browser. Please enter the doctor code manually.',
          );
        }
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      if (!this.isCurrentSession(session)) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        if (!this.destroyed) {
          this.status.set('error');
          this.message.set('Unable to initialise the camera preview.');
        }
        return;
      }

      this.stream = stream;
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      try {
        await video.play?.();
      } catch {
        // Ignore autoplay restrictions or headless/JSDOM environments without media playback
      }

      if (!this.isCurrentSession(session)) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const detectorCtor = (
        globalThis as typeof globalThis & { BarcodeDetector?: BarcodeDetectorConstructor }
      ).BarcodeDetector;
      if (detectorCtor) {
        try {
          this.detector = new detectorCtor({ formats: ['qr_code'] });
        } catch {
          this.detector = undefined;
        }
      }

      this.status.set('scanning');
      void this.scanFrame(session, video, onDetected);
    } catch {
      if (this.isCurrentSession(session)) {
        this.stop(video);
        this.status.set('error');
        this.message.set(
          'Camera permission was denied or the camera could not be opened. You can enter the doctor code manually.',
        );
      }
    } finally {
      this.starting.set(false);
    }
  }

  stop(video?: HTMLVideoElement): void {
    this.session++;
    if (this.scanTimer) {
      clearTimeout(this.scanTimer);
      this.scanTimer = undefined;
    }
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
    this.detector = undefined;
    if (video && typeof video.pause === 'function') {
      video.pause();
      video.srcObject = null;
    }
    if (!this.destroyed) {
      this.status.set('idle');
    }
  }

  destroy(video?: HTMLVideoElement): void {
    this.destroyed = true;
    this.stop(video);
  }

  private isCurrentSession(session: number): boolean {
    return !this.destroyed && session === this.session;
  }

  private scheduleScan(
    session: number,
    video: HTMLVideoElement,
    onDetected: (reference: string) => void,
  ): void {
    if (!this.isCurrentSession(session) || this.status() !== 'scanning') return;
    this.scanTimer = setTimeout(() => {
      this.scanTimer = undefined;
      void this.scanFrame(session, video, onDetected);
    }, 250);
  }

  private async scanFrame(
    session: number,
    video: HTMLVideoElement,
    onDetected: (reference: string) => void,
  ): Promise<void> {
    if (!this.isCurrentSession(session) || this.status() !== 'scanning' || this.scanInProgress) {
      return;
    }

    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      this.scheduleScan(session, video, onDetected);
      return;
    }

    this.scanInProgress = true;
    let captured = false;

    try {
      let reference = '';
      if (this.detector) {
        try {
          const codes = await this.detector.detect(video);
          reference = codes[0]?.rawValue.trim() ?? '';
        } catch {
          // Fall back to jsQR if native BarcodeDetector fails on this frame
        }
      }

      if (!reference && video.videoWidth > 0 && video.videoHeight > 0) {
        const scale = Math.min(1, 480 / video.videoWidth);
        const width = Math.max(1, Math.round(video.videoWidth * scale));
        const height = Math.max(1, Math.round(video.videoHeight * scale));
        if (!this.offscreenCanvas) {
          this.offscreenCanvas = document.createElement('canvas');
        }
        this.offscreenCanvas.width = width;
        this.offscreenCanvas.height = height;
        const ctx = this.offscreenCanvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, width, height);
          const imageData = ctx.getImageData(0, 0, width, height);
          reference = jsQR(imageData.data, width, height)?.data.trim() ?? '';
        }
      }

      if (!this.isCurrentSession(session) || this.status() !== 'scanning') return;

      if (reference) {
        captured = true;
        this.stop(video);
        this.status.set('found');
        onDetected(reference);
      }
    } catch {
      if (this.isCurrentSession(session)) {
        this.stop(video);
        this.status.set('error');
        this.message.set(
          'The QR code could not be read. Please try again or enter the code manually.',
        );
      }
    } finally {
      this.scanInProgress = false;
      if (!captured && this.isCurrentSession(session) && this.status() === 'scanning') {
        this.scheduleScan(session, video, onDetected);
      }
    }
  }
}
