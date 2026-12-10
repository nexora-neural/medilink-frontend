import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { SuperAdminPreview } from './super-admin-preview';

describe('Super Admin security policy checkbox rows', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SuperAdminPreview],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              data: { previewPage: 'security' },
              paramMap: convertToParamMap({}),
            },
          },
        },
      ],
    }).compileComponents();
  });

  it('toggles only when the checkbox itself is activated', () => {
    const fixture = TestBed.createComponent(SuperAdminPreview);
    fixture.detectChanges();

    const row = fixture.nativeElement.querySelector('.check') as HTMLElement;
    const checkbox = row.querySelector('input[type="checkbox"]') as HTMLInputElement;
    const text = row.querySelector('span') as HTMLSpanElement;

    expect(checkbox.checked).toBe(false);
    text.click();
    fixture.detectChanges();
    expect(checkbox.checked).toBe(false);

    row.click();
    fixture.detectChanges();
    expect(checkbox.checked).toBe(false);

    checkbox.click();
    fixture.detectChanges();
    expect(checkbox.checked).toBe(true);
  });
});
