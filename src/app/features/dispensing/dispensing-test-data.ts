import { ConfirmedPrescription, DispensingUnit } from './dispensing-api.service';

export function prescription(
  unit: DispensingUnit = 'tablet',
  strength: string | null = '500 mg',
): ConfirmedPrescription {
  return {
    shareId: 'share-1',
    organizationId: 'pharmacy-1',
    pharmacy: 'Test Pharmacy',
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    prescription: {
      prescription_id: 'rx-1',
      patient: { patient_user_id: 'patient-1', display_name: 'Test Patient', date_of_birth: null },
      issuer: {
        user_id: 'doctor-1',
        display_name: 'Test Doctor',
        role: 'doctor',
        verification_status: 'approved',
        organization_id: null,
        organization_name: null,
      },
      source: 'doctor',
      status: 'active',
      items: [
        {
          item: {
            id: 'item-1',
            prescription_id: 'rx-1',
            medicine_id: null,
            medicine_name_snapshot: 'Test Medicine',
            strength,
            dose_text: '1 tablet',
            route: null,
            frequency: 'Daily',
            duration_days: null,
            instructions: null,
            quantity: '30.000',
            quantity_unit: unit,
            is_prn: false,
            created_at: '2026-12-01T08:00:00Z',
          },
          dispensed_quantity: '10.000',
          remaining_quantity: '20.000',
        },
      ],
    },
  };
}
